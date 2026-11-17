//! Detect installed Java runtimes and pick the right one for a version.
//!
//! Minecraft needs a specific Java major version (8 for old versions, 17/21
//! for newer ones). Before downloading a runtime (a later step), the launcher
//! looks for Java that is already on the computer:
//!
//! 1. the launcher's own `runtimes/` folder (downloaded runtimes);
//! 2. `JAVA_HOME`;
//! 3. every folder on `PATH`;
//! 4. the Windows registry (`HKLM\SOFTWARE\JavaSoft`, `Eclipse Adoptium`, ...);
//! 5. the usual vendor folders under `Program Files` (and `Program Files (x86)`).
//!
//! Every found `java.exe` is asked `java -version`; the answer gives the exact
//! version string, the major version and the vendor. Duplicates (the same exe
//! found twice) are skipped.
//!
//! [`best_for`] then chooses the runtime to use: the exact major version when
//! available, otherwise the closest newer one.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Duration, SystemTime};

use serde::Serialize;

pub mod download;

/// The Java executable name: `java.exe` on Windows, `java` elsewhere.
const JAVA_EXE: &str = if cfg!(windows) { "java.exe" } else { "java" };

/// How long `java -version` may take before we give up on a runtime.
const VERSION_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(10);

/// How long the answer of one `java -version` call is reused.
const VERSION_CACHE_TTL: Duration = Duration::from_secs(10 * 60);

/// The cache key of one Java executable: its path plus the time it was
/// changed. A replaced `java.exe` has a new time, so it is asked again.
type VersionCacheKey = (PathBuf, Option<SystemTime>);

/// Cached `java -version` answers, per executable.
fn version_cache() -> &'static crate::cache::TtlCache<VersionCacheKey, Option<JavaVersionInfo>> {
    static CACHE: OnceLock<crate::cache::TtlCache<VersionCacheKey, Option<JavaVersionInfo>>> =
        OnceLock::new();
    CACHE.get_or_init(|| crate::cache::TtlCache::new(VERSION_CACHE_TTL, 256))
}

/// One Java runtime found on the computer.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaRuntime {
    /// Full path of the `java.exe` we run.
    pub path: String,
    /// Major version: 8, 17, 21, ...
    pub major_version: i32,
    /// Exact version reported by Java: "1.8.0_392", "21.0.1", ...
    pub version: String,
    /// Who built it, e.g. "Eclipse Adoptium", "Oracle", "Microsoft".
    pub vendor: String,
    /// Where it was found: "runtimes", "JAVA_HOME", "PATH", "registry" or
    /// "Program Files". Shown in the UI so the user understands the list.
    pub source: String,
}

/// Version information parsed from `java -version`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct JavaVersionInfo {
    /// Exact version string, e.g. "1.8.0_392".
    pub version: String,
    /// Major version, e.g. 8.
    pub major: i32,
    /// Vendor name guessed from the banner, e.g. "Eclipse Adoptium".
    pub vendor: String,
}

/// A `java.exe` found somewhere on disk, before it is asked its version.
struct Candidate {
    java: PathBuf,
    source: &'static str,
}

/// Finds every Java runtime we can, asks each for its version and returns them
/// sorted from newest to oldest. Runtimes that cannot be run or understood are
/// skipped, so an empty list simply means "no usable Java found".
///
/// The version of each executable is cached, so asking again does not start
/// `java -version` for every candidate a second time.
pub async fn detect(runtimes_dir: &Path) -> Vec<JavaRuntime> {
    let mut runtimes = Vec::new();

    for candidate in candidates(runtimes_dir).await {
        let Some(info) = java_version_of(&candidate.java).await else {
            continue;
        };
        tracing::info!(
            "found Java {} ({} {}) at {}",
            info.version,
            info.major,
            info.vendor,
            candidate.java.display()
        );
        runtimes.push(JavaRuntime {
            path: candidate.java.to_string_lossy().into_owned(),
            major_version: info.major,
            version: info.version,
            vendor: info.vendor,
            source: candidate.source.to_string(),
        });
    }

    runtimes.sort_by(|a, b| b.major_version.cmp(&a.major_version));
    runtimes
}

/// The version of one Java executable, reusing a recent answer.
///
/// Asking a runtime starts a process, which takes a moment. The answer is
/// therefore kept for a while — but only as long as the executable itself is
/// unchanged.
async fn java_version_of(java: &Path) -> Option<JavaVersionInfo> {
    let modified = tokio::fs::metadata(java)
        .await
        .ok()
        .and_then(|metadata| metadata.modified().ok());
    let key = (java.to_path_buf(), modified);

    if let Some(cached) = version_cache().get(&key) {
        return cached;
    }

    let info = match java_version_output(java).await {
        Some(output) => match parse_java_version(&output) {
            Some(info) => Some(info),
            None => {
                tracing::debug!(
                    "could not understand java -version output from {}",
                    java.display()
                );
                None
            }
        },
        None => {
            tracing::debug!("could not run {}", java.display());
            None
        }
    };
    version_cache().insert(key, info.clone());
    info
}

/// Picks the runtime to use for `required_major`: the exact match if one
/// exists, otherwise the closest newer runtime (a newer Java usually still
/// runs the game). Returns `None` when nothing suitable is installed.
pub fn best_for(runtimes: &[JavaRuntime], required_major: i32) -> Option<&JavaRuntime> {
    if let Some(exact) = runtimes
        .iter()
        .find(|runtime| runtime.major_version == required_major)
    {
        return Some(exact);
    }
    runtimes
        .iter()
        .filter(|runtime| runtime.major_version > required_major)
        .min_by_key(|runtime| runtime.major_version)
}

/// Runs `java -version` and reports whether the binary answers with exactly
/// `expected_major`. Used to sanity-check a runtime (a freshly downloaded
/// one especially) before trusting it for a launch.
async fn runs_with_major(java: &Path, expected_major: i32) -> bool {
    let Some(output) = java_version_output(java).await else {
        tracing::debug!("{} did not run", java.display());
        return false;
    };
    let Some(info) = parse_java_version(&output) else {
        tracing::debug!(
            "could not understand java -version output from {}",
            java.display()
        );
        return false;
    };
    if info.major != expected_major {
        tracing::warn!(
            "{} is Java {} but Java {} is needed",
            java.display(),
            info.major,
            expected_major
        );
        return false;
    }
    true
}

/// Parses the output of `java -version`.
///
/// Java 8 writes the banner to stderr, newer versions may use stdout, so the
/// caller passes both combined. The first line looks like one of:
///
/// ```text
/// java version "1.8.0_392"
/// openjdk version "21.0.1" 2023-10-17
/// java version "17.0.9" 2023-10-17 LTS
/// ```
pub fn parse_java_version(output: &str) -> Option<JavaVersionInfo> {
    // Take the text inside the quotes after the word "version".
    let version = output.lines().find_map(|line| {
        let start = line.find("version \"")? + "version \"".len();
        let rest = &line[start..];
        let end = rest.find('"')?;
        let version = &rest[..end];
        Some(version.to_string())
    })?;

    Some(JavaVersionInfo {
        major: major_from_version(&version)?,
        vendor: detect_vendor(output),
        version,
    })
}

/// The major version from a Java version string:
/// "1.8.0_392" -> 8, "17.0.9" -> 17, "21.0.1" -> 21.
///
/// Java 8 and older start with `1.`; newer versions start with the major
/// number itself.
fn major_from_version(version: &str) -> Option<i32> {
    let mut parts = version
        .split(['.', '_', '-', '+'])
        .filter(|part| !part.is_empty());
    let first: i32 = parts.next()?.parse().ok()?;
    if first == 1 {
        // "1.8.0_392" -> the second component is the real major version.
        parts.next()?.parse().ok()
    } else {
        Some(first)
    }
}

/// Guesses the vendor from the `java -version` banner. The banner names the
/// build, e.g. "OpenJDK Runtime Environment Temurin-21.0.1+12".
fn detect_vendor(output: &str) -> String {
    let text = output.to_lowercase();
    let vendor = if text.contains("temurin") || text.contains("eclipse adoptium") {
        "Eclipse Adoptium"
    } else if text.contains("adoptopenjdk") {
        "AdoptOpenJDK"
    } else if text.contains("corretto") {
        "Amazon Corretto"
    } else if text.contains("zulu") {
        "Azul Zulu"
    } else if text.contains("liberica") {
        "BellSoft Liberica"
    } else if text.contains("microsoft") {
        "Microsoft"
    } else if text.contains("graalvm") {
        "GraalVM"
    } else if text.contains("java(tm)") || text.contains("oracle") {
        "Oracle"
    } else if text.contains("openjdk") {
        "OpenJDK"
    } else {
        "Unknown"
    };
    vendor.to_string()
}

/// Runs `java -version` and returns stdout + stderr combined.
async fn java_version_output(java: &Path) -> Option<String> {
    let mut command = tokio::process::Command::new(java);
    command
        .arg("-version")
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::piped())
        // If the timeout below fires, dropping the child kills it.
        .kill_on_drop(true);
    #[cfg(windows)]
    {
        // Do not flash a console window for every candidate.
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }

    // A candidate that cannot be asked for its version is simply not a
    // candidate — but the reason belongs in the log file.
    let output = match tokio::time::timeout(VERSION_TIMEOUT, command.output()).await {
        Ok(Ok(output)) => output,
        Ok(Err(error)) => {
            tracing::debug!("could not run {}: {error}", java.display());
            return None;
        }
        Err(_) => {
            tracing::debug!("{} did not answer within the timeout", java.display());
            return None;
        }
    };

    let mut text = String::from_utf8_lossy(&output.stdout).into_owned();
    text.push_str(&String::from_utf8_lossy(&output.stderr));
    Some(text)
}

/// Collects every `java.exe` candidate, in priority order, without duplicates.
async fn candidates(runtimes_dir: &Path) -> Vec<Candidate> {
    let mut found: Vec<Candidate> = Vec::new();

    // 1. Runtimes the launcher downloaded: runtimes/<name>/bin/java.exe and
    //    runtimes/<component>/<platform>/bin/java.exe (Mojang's layout).
    for java in dir_children_java(runtimes_dir, 2).await {
        push_candidate(&mut found, java, "runtimes").await;
    }

    // 2. JAVA_HOME points at a JDK/JRE folder (its bin/ holds java.exe).
    if let Ok(home) = std::env::var("JAVA_HOME") {
        let home = home.trim().trim_matches('"');
        if !home.is_empty() {
            push_candidate(
                &mut found,
                PathBuf::from(home).join("bin").join(JAVA_EXE),
                "JAVA_HOME",
            )
            .await;
        }
    }

    // 3. Every folder on PATH.
    if let Ok(path) = std::env::var("PATH") {
        for dir in std::env::split_paths(&path) {
            push_candidate(&mut found, dir.join(JAVA_EXE), "PATH").await;
        }
    }

    // 4. Windows registry (JavaSoft, Eclipse Adoptium, Microsoft, ...).
    //    Registry reads are quick, but they do touch the disk, so they run on
    //    a blocking thread instead of the async runtime.
    #[cfg(windows)]
    {
        match tokio::task::spawn_blocking(registry_java_homes).await {
            Ok(homes) => {
                for home in homes {
                    push_candidate(&mut found, home, "registry").await;
                }
            }
            Err(error) => {
                // The task panicked — say so instead of pretending there is
                // no Java in the registry.
                tracing::warn!("could not read the Java registry entries: {error}");
            }
        }
    }

    // 5. The usual install folders under Program Files.
    for java in program_files_java().await {
        push_candidate(&mut found, java, "Program Files").await;
    }

    found
}

/// Adds `java` when it is a real file and not already in `found`.
async fn push_candidate(found: &mut Vec<Candidate>, java: PathBuf, source: &'static str) {
    let is_file = tokio::fs::metadata(&java)
        .await
        .map(|metadata| metadata.is_file())
        .unwrap_or(false);
    if !is_file {
        return;
    }
    let key = java.to_string_lossy().to_lowercase();
    if found
        .iter()
        .any(|candidate| candidate.java.to_string_lossy().to_lowercase() == key)
    {
        return;
    }
    found.push(Candidate { java, source });
}

/// Looks for `bin/java.exe` inside `folder` and up to `depth` levels below it.
/// Used for the launcher's own runtimes folder, whose exact layout can vary.
async fn dir_children_java(folder: &Path, depth: usize) -> Vec<PathBuf> {
    let mut result = Vec::new();
    let mut pending = vec![(folder.to_path_buf(), 0usize)];

    while let Some((dir, level)) = pending.pop() {
        let java = dir.join("bin").join(JAVA_EXE);
        if tokio::fs::metadata(&java).await.is_ok() {
            result.push(java);
        }
        if level >= depth {
            continue;
        }
        if let Ok(mut entries) = tokio::fs::read_dir(&dir).await {
            while let Ok(Some(entry)) = entries.next_entry().await {
                let is_dir = entry
                    .file_type()
                    .await
                    .map(|kind| kind.is_dir())
                    .unwrap_or(false);
                if is_dir {
                    pending.push((entry.path(), level + 1));
                }
            }
        }
    }

    result
}

/// Vendor folders under `Program Files` that commonly contain a Java runtime.
const PROGRAM_FILES_VENDORS: &[&str] = &[
    "Java",
    "Eclipse Adoptium",
    "Eclipse Foundation",
    "AdoptOpenJDK",
    "Zulu",
    "Azul Systems",
    "BellSoft",
    "Amazon Corretto",
    "Microsoft",
    "JetBrains",
];

/// Finds `java.exe` in the usual vendor folders under Program Files, Program
/// Files (x86) and `%LOCALAPPDATA%\Programs`.
async fn program_files_java() -> Vec<PathBuf> {
    let mut bases: Vec<PathBuf> = Vec::new();
    for variable in ["ProgramFiles", "ProgramFiles(x86)"] {
        if let Ok(base) = std::env::var(variable) {
            let base = base.trim().trim_matches('"');
            if !base.is_empty() {
                bases.push(PathBuf::from(base));
            }
        }
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let local = local.trim().trim_matches('"');
        if !local.is_empty() {
            bases.push(PathBuf::from(local).join("Programs"));
        }
    }

    let mut found = Vec::new();
    for base in bases {
        for vendor in PROGRAM_FILES_VENDORS {
            let vendor_dir = base.join(vendor);
            // <vendor>/<jdk>/bin/java.exe
            for java in dir_children_java(&vendor_dir, 1).await {
                found.push(java);
            }
        }
    }
    found
}

/// Reads the registry keys where Java installers store their home folder.
/// We look for values named `JavaHome` or `Path` and accept them when they
/// contain `bin\java.exe` (or are the exe itself).
#[cfg(windows)]
fn registry_java_homes() -> Vec<PathBuf> {
    use winreg::RegKey;
    use winreg::enums::{HKEY_LOCAL_MACHINE, KEY_READ};

    // Oracle's JavaSoft plus the common vendor keys (32- and 64-bit views).
    const ROOTS: &[&str] = &[
        "SOFTWARE\\JavaSoft",
        "SOFTWARE\\Eclipse Adoptium",
        "SOFTWARE\\Eclipse Foundation",
        "SOFTWARE\\Azul Systems\\Zulu",
        "SOFTWARE\\Microsoft\\JDK",
        "SOFTWARE\\WOW6432Node\\JavaSoft",
        "SOFTWARE\\WOW6432Node\\Eclipse Adoptium",
    ];

    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let mut homes = Vec::new();
    for root in ROOTS {
        if let Ok(key) = hklm.open_subkey_with_flags(root, KEY_READ) {
            collect_registry_homes(&key, 0, &mut homes);
        }
    }
    homes
}

/// Walks a registry key and its sub keys (installer keys are nested a few
/// levels deep), collecting every Java home folder.
#[cfg(windows)]
fn collect_registry_homes(key: &winreg::RegKey, depth: usize, homes: &mut Vec<PathBuf>) {
    // Installer keys are at most ~4 levels deep; the limit also stops us from
    // wandering through unrelated parts of the registry.
    if depth > 4 {
        return;
    }

    for value_name in ["JavaHome", "Path"] {
        if let Ok(value) = key.get_value::<String, _>(value_name) {
            let path = PathBuf::from(value.trim().trim_matches('"'));
            let java = if path
                .file_name()
                .is_some_and(|name| name.eq_ignore_ascii_case(JAVA_EXE))
            {
                Some(path.clone())
            } else {
                let java = path.join("bin").join(JAVA_EXE);
                java.is_file().then_some(java)
            };
            if let Some(java) = java {
                homes.push(java);
            }
        }
    }

    for sub_key in key.enum_keys().flatten() {
        if let Ok(child) = key.open_subkey(&sub_key) {
            collect_registry_homes(&child, depth + 1, homes);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_major_version_from_old_and_new_strings() {
        // The three formats from the task, plus the usual edge cases.
        assert_eq!(major_from_version("1.8.0_392"), Some(8));
        assert_eq!(major_from_version("17.0.9"), Some(17));
        assert_eq!(major_from_version("21.0.1"), Some(21));

        assert_eq!(major_from_version("1.7.0_80"), Some(7));
        assert_eq!(major_from_version("1.8.0"), Some(8));
        assert_eq!(major_from_version("9"), Some(9));
        assert_eq!(major_from_version("11.0.21+9"), Some(11));
        // Nonsense is rejected instead of guessed.
        assert_eq!(major_from_version(""), None);
        assert_eq!(major_from_version("not-a-version"), None);
        assert_eq!(major_from_version("1"), None);
    }

    #[test]
    fn parses_java_8_banner() {
        // Oracle Java 8 prints its version to stderr, in this shape.
        let output = "java version \"1.8.0_392\"\n\
                      Java(TM) SE Runtime Environment (build 1.8.0_392-b08)\n\
                      Java HotSpot(TM) 64-Bit Server VM (build 25.392-b08, mixed mode)\n";
        let info = parse_java_version(output).expect("Java 8 banner should parse");
        assert_eq!(info.version, "1.8.0_392");
        assert_eq!(info.major, 8);
        assert_eq!(info.vendor, "Oracle");
    }

    #[test]
    fn parses_temurin_21_banner() {
        let output = "openjdk version \"21.0.1\" 2023-10-17\n\
                      OpenJDK Runtime Environment Temurin-21.0.1+12 (build 21.0.1+12)\n\
                      OpenJDK 64-Bit Server VM Temurin-21.0.1+12 (build 21.0.1+12, mixed mode)\n";
        let info = parse_java_version(output).expect("Temurin banner should parse");
        assert_eq!(info.version, "21.0.1");
        assert_eq!(info.major, 21);
        assert_eq!(info.vendor, "Eclipse Adoptium");
    }

    #[test]
    fn parses_17_banner_and_detects_vendor() {
        let microsoft = "openjdk version \"17.0.9\" 2023-10-17 LTS\n\
                         OpenJDK Runtime Environment Microsoft-8021057 (build 17.0.9+8-LTS)\n";
        let info = parse_java_version(microsoft).expect("Microsoft banner should parse");
        assert_eq!(info.version, "17.0.9");
        assert_eq!(info.major, 17);
        assert_eq!(info.vendor, "Microsoft");

        // Unknown vendors still give a usable runtime.
        let unknown = "java version \"11.0.2\"\n";
        let info = parse_java_version(unknown).expect("plain banner should parse");
        assert_eq!(info.major, 11);
        assert_eq!(info.vendor, "Unknown");

        // Output without a version line is not a Java banner.
        assert!(parse_java_version("command not found").is_none());
    }

    /// A runtime with only the fields the picking tests care about.
    fn runtime(major: i32) -> JavaRuntime {
        JavaRuntime {
            path: format!("C:/Java/{major}/bin/java.exe"),
            major_version: major,
            version: format!("{major}.0.0"),
            vendor: "Test".to_string(),
            source: "test".to_string(),
        }
    }

    #[tokio::test]
    async fn the_version_of_one_executable_is_asked_only_once() {
        // A file that does not exist cannot be run; the answer is remembered
        // so the launcher does not try again for every call.
        let missing = PathBuf::from("this-java-does-not-exist.exe");
        let key = (missing.clone(), None);

        assert!(java_version_of(&missing).await.is_none());

        // The cached answer is the same one, so the cache was used.
        let cached = version_cache()
            .get(&key)
            .expect("the answer should be in the cache");
        assert!(cached.is_none());
    }

    #[test]
    fn best_java_is_the_exact_version_or_the_closest_newer_one() {
        let runtimes = vec![runtime(21), runtime(17), runtime(8)];

        // Exact match wins even when newer versions exist.
        assert_eq!(
            best_for(&runtimes, 17).map(|found| found.major_version),
            Some(17)
        );
        assert_eq!(
            best_for(&runtimes, 8).map(|found| found.major_version),
            Some(8)
        );
        // No exact match: the closest newer version is used.
        assert_eq!(
            best_for(&runtimes, 16).map(|found| found.major_version),
            Some(17)
        );
        assert_eq!(
            best_for(&runtimes, 9).map(|found| found.major_version),
            Some(17)
        );
        // Nothing new enough: we do not silently pick something older.
        assert!(best_for(&runtimes, 22).is_none());
    }
}
