//! Glue between the launcher and the Time Machine engine: resolves which
//! scope an instance uses, takes automatic snapshots with debouncing and
//! warning events, and keeps the instance's Minecraft version and loader in
//! step when a snapshot is restored.

use std::path::Path;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;
use tauri::{AppHandle, Emitter};

use crate::config::LauncherConfig;
use crate::error::AppError;
use crate::instance::{self, Instance};
use crate::time_machine::{self, Retention, Scope, SnapshotInfo, SnapshotReason};

/// Current time in milliseconds since the Unix epoch (0 when the clock is
/// before 1970, which can only happen on a misconfigured machine).
fn now_ms() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_millis() as i64)
        .unwrap_or(0)
}

/// Event sent to the frontend when an automatic snapshot fails.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct TimeMachineWarning {
    instance_id: String,
    message: String,
}

/// The scope an instance uses: its own override, otherwise the launcher
/// default from the config.
pub async fn resolve_scope(instance: &Instance, config: &LauncherConfig) -> Scope {
    instance
        .time_machine_scope
        .unwrap_or(config.time_machine_scope)
}

/// The instance details stored in a snapshot's `meta`, so restoring an old
/// snapshot also puts back the Minecraft version and loader it belongs to.
pub(crate) fn snapshot_meta(instance: &Instance) -> serde_json::Value {
    serde_json::json!({
        "mcVersion": instance.mc_version,
        "loader": instance.loader.as_str(),
        "loaderVersion": instance.loader_version,
    })
}

/// Restores `snapshot_id` into the instance's game folder. Refused while the
/// instance is running. Afterwards the instance's `mc_version`, `loader` and
/// `loader_version` are set back to the values stored in the snapshot.
pub(crate) async fn restore_snapshot_at(
    store_dir: &Path,
    instances_dir: &Path,
    instance_id: &str,
    snapshot_id: &str,
    running: &[String],
) -> Result<SnapshotInfo, AppError> {
    let instance = instance::get(instances_dir, instance_id).await?;
    if running.iter().any(|id| id == instance_id) {
        return Err(AppError::message(
            "Close the game before restoring a snapshot: this instance is running.",
        ));
    }

    let game_dir = instance::minecraft_dir(instances_dir, instance_id);
    let restored = time_machine::restore(store_dir, &game_dir, instance_id, snapshot_id).await?;

    // Put the Minecraft version and loader back from the snapshot's meta, so
    // worlds and mods match the version the game will launch with.
    let meta = &restored.meta;
    let mc_version = meta
        .get("mcVersion")
        .and_then(|value| value.as_str())
        .map(str::trim)
        .filter(|value| !value.is_empty());
    let loader = meta
        .get("loader")
        .and_then(|value| value.as_str())
        .map(crate::instance::Loader::parse)
        .transpose()?;
    let loader_version = meta
        .get("loaderVersion")
        .and_then(|value| value.as_str())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string);

    let mut updated = instance.clone();
    if let Some(mc_version) = mc_version {
        if updated.mc_version != mc_version {
            updated.mc_version = mc_version.to_string();
        }
    }
    if let Some(loader) = loader {
        updated.loader = loader;
    }
    if meta.get("loaderVersion").is_some() {
        updated.loader_version = loader_version;
    }
    if updated != instance {
        instance::update(instances_dir, &updated).await?;
    }
    Ok(restored)
}

/// Takes an automatic snapshot, never failing the caller: errors are logged
/// and reported through `notify` (the app turns them into the
/// `time-machine-warning` event). `BeforeChange` snapshots for the same
/// instance are skipped when one was taken in the last 60 seconds.
#[allow(clippy::too_many_arguments)]
pub(crate) async fn auto_snapshot_at(
    store_dir: &Path,
    instances_dir: &Path,
    config: &LauncherConfig,
    instance_id: &str,
    reason: SnapshotReason,
    label: &str,
    now_ms: i64,
    notify: &(dyn Fn(&str) + Send + Sync),
) {
    let result = try_auto_snapshot(
        store_dir,
        instances_dir,
        config,
        instance_id,
        reason,
        label,
        now_ms,
    )
    .await;
    if let Err(error) = result {
        let message = error.to_string();
        tracing::warn!("Time Machine snapshot failed for instance {instance_id}: {message}");
        notify(&message);
    }
}

/// The body of [`auto_snapshot_at`], with errors still reported as `Result`.
#[allow(clippy::too_many_arguments)]
async fn try_auto_snapshot(
    store_dir: &Path,
    instances_dir: &Path,
    config: &LauncherConfig,
    instance_id: &str,
    reason: SnapshotReason,
    label: &str,
    now_ms: i64,
) -> Result<(), AppError> {
    if reason == SnapshotReason::BeforeChange {
        let snapshots = time_machine::list(store_dir, instance_id).await?;
        let recent = snapshots.iter().any(|snapshot| {
            snapshot.reason == SnapshotReason::BeforeChange
                && now_ms - snapshot.created_ms < 60_000
        });
        if recent {
            tracing::debug!("skipping BeforeChange snapshot: one was just taken for {instance_id}");
            return Ok(());
        }
    }

    let instance = instance::get(instances_dir, instance_id).await?;
    let scope = resolve_scope(&instance, config).await;
    let game_dir = instance::minecraft_dir(instances_dir, instance_id);
    time_machine::create(
        store_dir,
        &game_dir,
        instance_id,
        scope,
        reason,
        label,
        snapshot_meta(&instance),
    )
    .await?;
    time_machine::prune(store_dir, instance_id, &Retention::default()).await?;
    Ok(())
}

/// Sends a Time Machine warning to the frontend (and logs it).
fn emit_warning(app: &AppHandle, instance_id: &str, message: &str) {
    tracing::warn!("Time Machine warning for instance {instance_id}: {message}");
    if let Err(error) = app.emit(
        "time-machine-warning",
        TimeMachineWarning {
            instance_id: instance_id.to_string(),
            message: message.to_string(),
        },
    ) {
        tracing::warn!("could not send the Time Machine warning to the frontend: {error}");
    }
}

/// Takes an automatic snapshot and prunes old ones. Never returns an error:
/// failures are logged and emitted as `time-machine-warning`.
pub async fn auto_snapshot(
    app: &AppHandle,
    instance_id: &str,
    reason: SnapshotReason,
    label: &str,
) {
    let store_dir = match crate::paths::time_machine_dir() {
        Ok(path) => path,
        Err(error) => {
            emit_warning(app, instance_id, &error.to_string());
            return;
        }
    };
    let instances_dir = match crate::paths::instances_dir() {
        Ok(path) => path,
        Err(error) => {
            emit_warning(app, instance_id, &error.to_string());
            return;
        }
    };
    let config_file = match crate::paths::config_file() {
        Ok(path) => path,
        Err(error) => {
            emit_warning(app, instance_id, &error.to_string());
            return;
        }
    };
    let config = match crate::config::load(&config_file).await {
        Ok(config) => config,
        Err(error) => {
            emit_warning(app, instance_id, &error.to_string());
            return;
        }
    };
    let notify = |message: &str| emit_warning(app, instance_id, message);
    auto_snapshot_at(
        &store_dir,
        &instances_dir,
        &config,
        instance_id,
        reason,
        label,
        now_ms(),
        &notify,
    )
    .await;
}

/// Called when a game ends: takes a `GameExit` snapshot only when the
/// instance's effective scope includes worlds (`PlusWorlds` or `Everything`).
pub async fn auto_snapshot_on_game_exit(app: &AppHandle, instance_id: &str) {
    let store_dir = match crate::paths::time_machine_dir() {
        Ok(path) => path,
        Err(error) => {
            emit_warning(app, instance_id, &error.to_string());
            return;
        }
    };
    let instances_dir = match crate::paths::instances_dir() {
        Ok(path) => path,
        Err(error) => {
            emit_warning(app, instance_id, &error.to_string());
            return;
        }
    };
    let instance = match instance::get(&instances_dir, instance_id).await {
        Ok(instance) => instance,
        Err(error) => {
            emit_warning(app, instance_id, &error.to_string());
            return;
        }
    };
    let config_file = match crate::paths::config_file() {
        Ok(path) => path,
        Err(error) => {
            emit_warning(app, instance_id, &error.to_string());
            return;
        }
    };
    let config = match crate::config::load(&config_file).await {
        Ok(config) => config,
        Err(error) => {
            emit_warning(app, instance_id, &error.to_string());
            return;
        }
    };
    let scope = resolve_scope(&instance, &config).await;
    if !matches!(scope, Scope::PlusWorlds | Scope::Everything) {
        return;
    }
    let notify = |message: &str| emit_warning(app, instance_id, message);
    auto_snapshot_at(
        &store_dir,
        &instances_dir,
        &config,
        instance_id,
        SnapshotReason::GameExit,
        "After playing",
        now_ms(),
        &notify,
    )
    .await;
}

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use super::*;
    use crate::instance::Loader;

    /// A tempdir with an instances folder and a Time Machine store.
    async fn fixture() -> (
        tempfile::TempDir,
        std::path::PathBuf,
        std::path::PathBuf,
    ) {
        let dir = tempfile::tempdir().expect("temp dir");
        let instances_dir = dir.path().join("instances");
        let store_dir = dir.path().join("timemachine");
        tokio::fs::create_dir_all(&instances_dir)
            .await
            .expect("instances dir");
        (dir, instances_dir, store_dir)
    }

    #[tokio::test]
    async fn instance_scope_overrides_the_config_default() {
        let (_dir, instances_dir, _store) = fixture().await;
        let mut instance = instance::create(&instances_dir, "Scope test", "1.21.4", None, None)
            .await
            .expect("create instance");
        let mut config = LauncherConfig::default();
        config.time_machine_scope = Scope::PlusWorlds;

        // Without an override the launcher default applies.
        assert_eq!(resolve_scope(&instance, &config).await, Scope::PlusWorlds);

        // An instance override wins over the config.
        instance.time_machine_scope = Some(Scope::Everything);
        assert_eq!(resolve_scope(&instance, &config).await, Scope::Everything);
        instance.time_machine_scope = Some(Scope::ModsAndConfigs);
        assert_eq!(
            resolve_scope(&instance, &config).await,
            Scope::ModsAndConfigs
        );
    }

    #[tokio::test]
    async fn restore_puts_mc_version_and_loader_back_on_the_instance() {
        let (_dir, instances_dir, store_dir) = fixture().await;
        let mut instance = instance::create(&instances_dir, "Old pack", "1.20.1", None, None)
            .await
            .expect("create instance");
        instance.loader = Loader::Fabric;
        instance.loader_version = Some("0.16.9".to_string());
        let instance = instance::update(&instances_dir, &instance)
            .await
            .expect("update instance");

        let game_dir = instance::minecraft_dir(&instances_dir, &instance.id);
        tokio::fs::create_dir_all(game_dir.join("config"))
            .await
            .expect("config dir");
        tokio::fs::write(game_dir.join("config").join("old.txt"), "old")
            .await
            .expect("write file");
        let snapshot = time_machine::create(
            &store_dir,
            &game_dir,
            &instance.id,
            Scope::ModsAndConfigs,
            SnapshotReason::Manual,
            "Before upgrade",
            snapshot_meta(&instance),
        )
        .await
        .expect("create snapshot");

        // The instance was upgraded to a newer version and vanilla since.
        let mut upgraded = instance.clone();
        upgraded.mc_version = "1.21.4".to_string();
        upgraded.loader = Loader::None;
        upgraded.loader_version = None;
        let upgraded = instance::update(&instances_dir, &upgraded)
            .await
            .expect("update upgraded instance");

        let restored =
            restore_snapshot_at(&store_dir, &instances_dir, &instance.id, &snapshot.id, &[])
                .await
                .expect("restore should succeed");
        assert_eq!(restored.id, snapshot.id);

        let after = instance::get(&instances_dir, &instance.id)
            .await
            .expect("read instance");
        assert_eq!(after.mc_version, "1.20.1");
        assert_eq!(after.loader, Loader::Fabric);
        assert_eq!(after.loader_version.as_deref(), Some("0.16.9"));
        // Unrelated settings stay as they were.
        assert_eq!(after.name, upgraded.name);
    }

    #[tokio::test]
    async fn restore_is_refused_while_the_instance_is_running() {
        let (_dir, instances_dir, store_dir) = fixture().await;
        let instance = instance::create(&instances_dir, "Running pack", "1.21.4", None, None)
            .await
            .expect("create instance");
        let game_dir = instance::minecraft_dir(&instances_dir, &instance.id);
        tokio::fs::create_dir_all(game_dir.join("config"))
            .await
            .expect("config dir");
        tokio::fs::write(game_dir.join("config").join("a.txt"), "before")
            .await
            .expect("write file");
        let snapshot = time_machine::create(
            &store_dir,
            &game_dir,
            &instance.id,
            Scope::ModsAndConfigs,
            SnapshotReason::Manual,
            "Good state",
            snapshot_meta(&instance),
        )
        .await
        .expect("create snapshot");
        tokio::fs::write(game_dir.join("config").join("a.txt"), "changed")
            .await
            .expect("change file");

        let error = restore_snapshot_at(
            &store_dir,
            &instances_dir,
            &instance.id,
            &snapshot.id,
            &[instance.id.clone()],
        )
        .await
        .expect_err("restore while running must be refused");
        assert!(
            error.to_string().to_lowercase().contains("running"),
            "the message should say the instance is running: {error}"
        );
        // The files were not touched.
        let content = tokio::fs::read_to_string(game_dir.join("config").join("a.txt"))
            .await
            .expect("read file");
        assert_eq!(content, "changed");
    }

    #[tokio::test]
    async fn auto_snapshot_failure_does_not_fail_the_caller() {
        let (_dir, instances_dir, store_dir) = fixture().await;
        let config = LauncherConfig::default();
        let warnings: Arc<Mutex<Vec<String>>> = Default::default();
        let captured = warnings.clone();

        // An instance id with no instance folder makes the snapshot fail.
        let missing_id = uuid::Uuid::new_v4().to_string();
        auto_snapshot_at(
            &store_dir,
            &instances_dir,
            &config,
            &missing_id,
            SnapshotReason::BeforeChange,
            "Before change",
            now_ms(),
            &move |message| captured.lock().expect("lock").push(message.to_string()),
        )
        .await;

        // The function returned normally and reported the problem as a warning.
        let messages = warnings.lock().expect("lock").clone();
        assert_eq!(messages.len(), 1, "one warning expected: {messages:?}");
        assert!(!messages[0].trim().is_empty());
    }

    #[tokio::test]
    async fn auto_snapshot_is_debounced_to_one_per_minute_per_instance() {
        let (_dir, instances_dir, store_dir) = fixture().await;
        let mut config = LauncherConfig::default();
        config.time_machine_scope = Scope::PlusWorlds;
        let first = instance::create(&instances_dir, "First", "1.21.4", None, None)
            .await
            .expect("create first");
        let second = instance::create(&instances_dir, "Second", "1.21.4", None, None)
            .await
            .expect("create second");
        for (instance, name) in [(&first, "a.txt"), (&second, "b.txt")] {
            let game_dir = instance::minecraft_dir(&instances_dir, &instance.id);
            tokio::fs::create_dir_all(game_dir.join("config"))
                .await
                .expect("config dir");
            tokio::fs::write(game_dir.join("config").join(name), "data")
                .await
                .expect("write file");
        }
        let notify = |_message: &str| {};

        let now = now_ms();
        auto_snapshot_at(
            &store_dir,
            &instances_dir,
            &config,
            &first.id,
            SnapshotReason::BeforeChange,
            "Before change",
            now,
            &notify,
        )
        .await;
        assert_eq!(
            time_machine::list(&store_dir, &first.id)
                .await
                .expect("list")
                .len(),
            1
        );

        // A second BeforeChange snapshot right away is skipped.
        auto_snapshot_at(
            &store_dir,
            &instances_dir,
            &config,
            &first.id,
            SnapshotReason::BeforeChange,
            "Before another change",
            now,
            &notify,
        )
        .await;
        assert_eq!(
            time_machine::list(&store_dir, &first.id)
                .await
                .expect("list")
                .len(),
            1,
            "the second snapshot within the minute must be skipped"
        );

        // Another instance is debounced separately.
        auto_snapshot_at(
            &store_dir,
            &instances_dir,
            &config,
            &second.id,
            SnapshotReason::BeforeChange,
            "Before change",
            now,
            &notify,
        )
        .await;
        assert_eq!(
            time_machine::list(&store_dir, &second.id)
                .await
                .expect("list")
                .len(),
            1
        );

        // Once a minute has passed since the last snapshot, a new one is taken.
        auto_snapshot_at(
            &store_dir,
            &instances_dir,
            &config,
            &first.id,
            SnapshotReason::BeforeChange,
            "Before change after a minute",
            now + 120_000,
            &notify,
        )
        .await;
        assert_eq!(
            time_machine::list(&store_dir, &first.id)
                .await
                .expect("list")
                .len(),
            2,
            "a new snapshot should be taken after the minute has passed"
        );
    }

}
