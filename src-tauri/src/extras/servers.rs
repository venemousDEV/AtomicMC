//! The multiplayer server list of one instance (`minecraft/servers.dat`).
//!
//! `servers.dat` is NBT: a root compound named "Servers" holding a "servers"
//! list of compounds, each with `name`, `ip` and `icon` (base64 PNG) plus
//! optional fields like `hidden`. The UI edits only those three fields;
//! everything else the game stored is preserved as-is.

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use fastnbt::{SerOpts, Value};
use serde::{Deserialize, Serialize};
use tokio::fs;

use crate::error::AppError;
use crate::instance;

/// One server entry of the game's multiplayer server list.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameServer {
    /// The name shown in the game's server list.
    pub name: String,
    /// The server address ("host:port").
    pub ip: String,
    /// The server icon as base64 PNG (empty = no icon).
    pub icon: String,
}

/// Path of the instance's `minecraft/servers.dat`.
fn servers_file(instances_dir: &Path, id: &str) -> PathBuf {
    instance::minecraft_dir(instances_dir, id).join("servers.dat")
}

/// Parses raw NBT bytes into the root compound (readable error when broken).
fn parse_root(bytes: &[u8]) -> Result<HashMap<String, Value>, AppError> {
    match fastnbt::from_bytes::<Value>(bytes)
        .map_err(|error| AppError::message(format!("servers.dat is broken: {error}")))?
    {
        Value::Compound(fields) => Ok(fields),
        _ => Err(AppError::message(
            "servers.dat is broken: the root is not a compound",
        )),
    }
}

/// Reads a string field of an NBT compound, or "" when missing/other type.
fn string_field(fields: &HashMap<String, Value>, key: &str) -> String {
    fields
        .get(key)
        .and_then(|value| value.as_str())
        .unwrap_or("")
        .to_string()
}

/// Reads the servers of one instance in file order. A missing servers.dat
/// simply means an empty list (the game creates the file when adding servers).
pub async fn list(instances_dir: &Path, id: &str) -> Result<Vec<GameServer>, AppError> {
    instance::validate_id(id)?;
    let file = servers_file(instances_dir, id);
    // The async file system is used here so the check cannot block the UI.
    let is_file = fs::metadata(&file)
        .await
        .map(|metadata| metadata.is_file())
        .unwrap_or(false);
    if !is_file {
        return Ok(Vec::new());
    }
    let bytes = fs::read(&file).await?;
    let root = parse_root(&bytes)?;
    let mut servers = Vec::new();
    if let Some(Value::List(entries)) = root.get("servers") {
        for entry in entries {
            if let Value::Compound(fields) = entry {
                servers.push(GameServer {
                    name: string_field(fields, "name"),
                    ip: string_field(fields, "ip"),
                    icon: string_field(fields, "icon"),
                });
            }
        }
    }
    Ok(servers)
}

/// Saves the edited server list back to `servers.dat`. Existing entries keep
/// the fields the UI does not manage (like `hidden`); entries the frontend
/// removed are dropped and new ones start fresh.
pub async fn save(instances_dir: &Path, id: &str, servers: &[GameServer]) -> Result<(), AppError> {
    instance::validate_id(id)?;
    for server in servers {
        if server.name.trim().is_empty() {
            return Err(AppError::message("A server needs a name"));
        }
        if server.ip.trim().is_empty() {
            return Err(AppError::message("A server needs an address (IP)"));
        }
    }
    let file = servers_file(instances_dir, id);
    // Load the old file so fields we do not manage survive the rewrite.
    // The async file system is used here so the check cannot block the UI.
    let has_old_file = fs::metadata(&file)
        .await
        .map(|metadata| metadata.is_file())
        .unwrap_or(false);
    let mut root = if has_old_file {
        parse_root(&fs::read(&file).await?)?
    } else {
        HashMap::new()
    };
    let old_entries: Vec<Value> = match root.get("servers") {
        Some(Value::List(entries)) => entries.clone(),
        _ => Vec::new(),
    };

    let mut entries = Vec::with_capacity(servers.len());
    for (index, server) in servers.iter().enumerate() {
        let mut fields = match old_entries.get(index) {
            Some(Value::Compound(old)) => old.clone(),
            _ => HashMap::new(),
        };
        fields.insert("name".into(), Value::String(server.name.trim().to_string()));
        fields.insert("ip".into(), Value::String(server.ip.trim().to_string()));
        fields.insert("icon".into(), Value::String(server.icon.clone()));
        entries.push(Value::Compound(fields));
    }
    root.insert("servers".to_string(), Value::List(entries));

    // Vanilla writes servers.dat with the root compound named "Servers".
    let bytes =
        fastnbt::to_bytes_with_opts(&Value::Compound(root), SerOpts::new().root_name("Servers"))
            .map_err(|error| AppError::message(format!("could not write servers.dat: {error}")))?;
    fs::create_dir_all(instance::minecraft_dir(instances_dir, id)).await?;
    fs::write(&file, bytes).await?;
    tracing::info!("Saved {} servers to {}", servers.len(), file.display());
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Serializes a servers.dat with the given entries (each a compound of
    /// field name -> NBT value).
    fn test_servers_dat(entries: Vec<HashMap<String, Value>>) -> Vec<u8> {
        let root: HashMap<String, Value> = HashMap::from([(
            "servers".to_string(),
            Value::List(entries.into_iter().map(Value::Compound).collect()),
        )]);
        fastnbt::to_bytes_with_opts(&Value::Compound(root), SerOpts::new().root_name("Servers"))
            .expect("NBT should serialize")
    }

    /// Builds one server compound with name, ip and a "hidden" flag.
    fn server(name: &str, ip: &str, hidden: i8) -> HashMap<String, Value> {
        HashMap::from([
            ("name".to_string(), Value::String(name.to_string())),
            ("ip".to_string(), Value::String(ip.to_string())),
            ("icon".to_string(), Value::String(String::new())),
            ("hidden".to_string(), Value::Byte(hidden)),
        ])
    }

    #[tokio::test]
    async fn missing_file_is_an_empty_list() {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let instances = temp.path().join("instances");
        let instance = crate::instance::create(&instances, "Test", "1.21.4", None, None)
            .await
            .expect("instance should be created");
        let servers = list(&instances, &instance.id)
            .await
            .expect("list should succeed");
        assert!(servers.is_empty());
    }

    #[tokio::test]
    async fn list_reads_servers_from_nbt() {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let instances = temp.path().join("instances");
        let instance = crate::instance::create(&instances, "Test", "1.21.4", None, None)
            .await
            .expect("instance should be created");
        let file = servers_file(&instances, &instance.id);
        fs::create_dir_all(instance::minecraft_dir(&instances, &instance.id))
            .await
            .unwrap();
        fs::write(
            &file,
            test_servers_dat(vec![server("Hypixel", "mc.hypixel.net", 0)]),
        )
        .await
        .unwrap();

        let servers = list(&instances, &instance.id)
            .await
            .expect("list should succeed");
        assert_eq!(
            servers,
            vec![GameServer {
                name: "Hypixel".to_string(),
                ip: "mc.hypixel.net".to_string(),
                icon: String::new(),
            }]
        );
    }

    #[tokio::test]
    async fn save_round_trips_and_keeps_unknown_fields() {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let instances = temp.path().join("instances");
        let instance = crate::instance::create(&instances, "Test", "1.21.4", None, None)
            .await
            .expect("instance should be created");
        fs::create_dir_all(instance::minecraft_dir(&instances, &instance.id))
            .await
            .unwrap();
        fs::write(
            servers_file(&instances, &instance.id),
            test_servers_dat(vec![server("Old", "old.example.com", 1)]),
        )
        .await
        .unwrap();

        // Edit the first server and add a second one.
        let edited = vec![
            GameServer {
                name: "Renamed".to_string(),
                ip: "new.example.com".to_string(),
                icon: "abc".to_string(),
            },
            GameServer {
                name: "Fresh".to_string(),
                ip: "fresh.example.com".to_string(),
                icon: String::new(),
            },
        ];
        save(&instances, &instance.id, &edited)
            .await
            .expect("save should succeed");

        // The list command reads the new values back.
        let servers = list(&instances, &instance.id)
            .await
            .expect("list should succeed");
        assert_eq!(servers.len(), 2);
        assert_eq!(servers[0].name, "Renamed");
        assert_eq!(servers[1].ip, "fresh.example.com");

        // The "hidden" flag we never touch survived the rewrite.
        let bytes = fs::read(servers_file(&instances, &instance.id))
            .await
            .unwrap();
        let root = parse_root(&bytes).expect("saved file should parse");
        let Some(Value::List(entries)) = root.get("servers") else {
            panic!("servers list should exist");
        };
        let Some(Value::Compound(fields)) = entries.first() else {
            panic!("first entry should be a compound");
        };
        assert_eq!(fields.get("hidden"), Some(&Value::Byte(1)));
    }

    #[tokio::test]
    async fn save_rejects_empty_name_or_ip() {
        let temp = tempfile::tempdir().expect("temp dir should be created");
        let instances = temp.path().join("instances");
        let instance = crate::instance::create(&instances, "Test", "1.21.4", None, None)
            .await
            .expect("instance should be created");
        let empty_name = vec![GameServer {
            name: "  ".to_string(),
            ip: "a.example.com".to_string(),
            icon: String::new(),
        }];
        assert!(save(&instances, &instance.id, &empty_name).await.is_err());
        let empty_ip = vec![GameServer {
            name: "Name".to_string(),
            ip: "  ".to_string(),
            icon: String::new(),
        }];
        assert!(save(&instances, &instance.id, &empty_ip).await.is_err());
        // Nothing was written.
        assert!(!servers_file(&instances, &instance.id).exists());
    }
}
