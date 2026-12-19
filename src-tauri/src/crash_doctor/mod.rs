//! Crash Doctor: reads the game log and crash report and explains common
//! crashes in plain English, with an optional one-click fix.
//!
//! Rules live in `rules.json` (embedded in the binary) so adding one is a
//! JSON edit plus a test log; no AI or network is involved.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::{Duration, SystemTime};

use regex::Regex;
use serde::{Deserialize, Serialize};
use tokio::io::{AsyncReadExt, AsyncSeekExt};

/// The rule list, embedded so the binary needs no extra data files.
const RULES_JSON: &str = include_str!("rules.json");

/// How serious a finding is.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Severity {
    Error,
    Warning,
}

/// A one-click repair the UI can offer for a finding.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(
    tag = "kind",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum Fix {
    RaiseMemory { to_mb: u32 },
    UseJava { major: i32 },
    InstallMod { project: String },
    DisableMod { file_name: String },
    OpenJavaSettings,
}

/// One explained problem found in the logs.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    pub id: String,
    pub severity: Severity,
    pub title: String,
    pub explanation: String,
    pub evidence: String,
    pub fix: Option<Fix>,
}

/// The text and context the rules are checked against.
pub struct DiagnoseInput<'a> {
    pub log: &'a str,
    pub crash_report: Option<&'a str>,
    pub memory_max_mb: u32,
    pub installed_mods: &'a [String],
}

/// One rule as written in `rules.json`.
#[derive(Debug, Deserialize)]
struct Rule {
    id: String,
    severity: Severity,
    pattern: String,
    title: String,
    explanation: String,
    #[serde(default)]
    fix: Option<FixTemplate>,
}

/// The fix as written in `rules.json`; values that depend on the log or the
/// instance (memory size, Java version, mod file) are filled in at runtime.
#[derive(Debug, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
enum FixTemplate {
    RaiseMemory,
    UseJava,
    InstallMod { project: String },
    DisableMod,
    OpenJavaSettings,
}

/// A rule with its regular expression compiled once for the whole process.
struct CompiledRule {
    id: String,
    severity: Severity,
    regex: Regex,
    title: String,
    explanation: String,
    fix: Option<FixTemplate>,
}

/// Compiles the embedded rule list; failures are logged and leave no rules.
fn rules() -> &'static [CompiledRule] {
    static RULES: OnceLock<Vec<CompiledRule>> = OnceLock::new();
    RULES.get_or_init(|| match load_rules() {
        Ok(rules) => rules,
        Err(error) => {
            tracing::error!("could not load the Crash Doctor rules: {error}");
            Vec::new()
        }
    })
}

/// Parses and compiles the embedded rule data.
fn load_rules() -> Result<Vec<CompiledRule>, String> {
    let rules: Vec<Rule> =
        serde_json::from_str(RULES_JSON).map_err(|error| format!("invalid rules.json: {error}"))?;
    rules
        .into_iter()
        .map(|rule| {
            let regex = Regex::new(&rule.pattern)
                .map_err(|error| format!("rule {} has an invalid pattern: {error}", rule.id))?;
            Ok(CompiledRule {
                id: rule.id,
                severity: rule.severity,
                regex,
                title: rule.title,
                explanation: rule.explanation,
                fix: rule.fix,
            })
        })
        .collect()
}

/// Finds the first matching line inside one text.
fn first_matching_line<'a>(rule: &CompiledRule, text: &'a str) -> Option<&'a str> {
    let found = rule.regex.find(text)?;
    let line_start = text[..found.start()]
        .rfind('\n')
        .map_or(0, |index| index + 1);
    let line_end = text[found.end()..]
        .find('\n')
        .map_or(text.len(), |index| found.end() + index);
    Some(&text[line_start..line_end])
}

/// Finds the first matching line in the log, then in the crash report.
fn find_matching_line<'a>(rule: &CompiledRule, input: &DiagnoseInput<'a>) -> Option<&'a str> {
    first_matching_line(rule, input.log).or_else(|| {
        input
            .crash_report
            .and_then(|report| first_matching_line(rule, report))
    })
}

/// Trims a matching line for display and caps it at 200 characters.
fn evidence_from(line: &str) -> String {
    line.trim().chars().take(200).collect()
}

/// Doubles the memory, caps it at 16384 MB and rounds up to a 512 MB step.
fn raise_memory_to(memory_max_mb: u32) -> u32 {
    const CAP_MB: u32 = 16384;
    let doubled = memory_max_mb.saturating_mul(2).min(CAP_MB);
    let stepped = (doubled + 511) / 512 * 512;
    stepped.min(CAP_MB)
}

/// Reads the `class file version` number out of a line, if present.
fn class_file_version(text: &str) -> Option<i32> {
    static PATTERN: OnceLock<Option<Regex>> = OnceLock::new();
    let pattern = PATTERN
        .get_or_init(|| Regex::new(r"(?i)class file version (\d+)").ok())
        .as_ref()?;
    pattern
        .captures(text)
        .and_then(|captures| captures.get(1))
        .and_then(|value| value.as_str().parse().ok())
}

/// Turns the wrong-Java template into a concrete Java major version.
fn use_java_fix(line: &str, input: &DiagnoseInput) -> Option<Fix> {
    let version = class_file_version(line)
        .or_else(|| class_file_version(input.log))
        .or_else(|| input.crash_report.and_then(class_file_version))?;
    // Java 8 has class file version 52 (version minus 44).
    (version >= 45).then_some(Fix::UseJava {
        major: version - 44,
    })
}

/// Finds the installed mod file whose name contains the failing mod id.
fn disable_mod_fix(rule: &CompiledRule, line: &str, installed_mods: &[String]) -> Option<Fix> {
    let mod_id = rule
        .regex
        .captures(line)
        .and_then(|captures| captures.get(1))
        .map(|matched| matched.as_str().to_lowercase())?;
    let file_name = installed_mods
        .iter()
        .find(|name| name.to_lowercase().contains(&mod_id))?
        .clone();
    Some(Fix::DisableMod { file_name })
}

/// Builds the concrete fix for one rule, or `None` when the rule has no fix
/// or the details it needs are missing from the log and instance.
fn resolve_fix(rule: &CompiledRule, line: &str, input: &DiagnoseInput) -> Option<Fix> {
    match rule.fix.as_ref()? {
        FixTemplate::RaiseMemory => Some(Fix::RaiseMemory {
            to_mb: raise_memory_to(input.memory_max_mb),
        }),
        FixTemplate::UseJava => use_java_fix(line, input),
        FixTemplate::InstallMod { project } => Some(Fix::InstallMod {
            project: project.clone(),
        }),
        FixTemplate::DisableMod => disable_mod_fix(rule, line, input.installed_mods),
        FixTemplate::OpenJavaSettings => Some(Fix::OpenJavaSettings),
    }
}

/// How many bytes of the tail of `logs/latest.log` are read.
const LOG_TAIL_BYTES: u64 = 2 * 1024 * 1024;
/// A crash report counts as part of the last run only when this fresh.
const CRASH_REPORT_MAX_AGE: Duration = Duration::from_secs(10 * 60);

/// Reads the last 2 MiB of `logs/latest.log` and the newest file in
/// `crash-reports/`, but only when that file was modified within the last 10
/// minutes. Missing or unreadable files give empty results.
pub async fn read_run_files(game_dir: &Path) -> (String, Option<String>) {
    let log = read_log_tail(&game_dir.join("logs").join("latest.log")).await;
    let report = read_fresh_crash_report(&game_dir.join("crash-reports")).await;
    (log, report)
}

/// Reads the last [`LOG_TAIL_BYTES`] of a log file as text.
async fn read_log_tail(path: &Path) -> String {
    let mut file = match tokio::fs::File::open(path).await {
        Ok(file) => file,
        Err(_) => return String::new(),
    };
    let len = match file.metadata().await {
        Ok(metadata) => metadata.len(),
        Err(_) => return String::new(),
    };
    if len > LOG_TAIL_BYTES
        && let Err(error) = file
            .seek(std::io::SeekFrom::Start(len - LOG_TAIL_BYTES))
            .await
    {
        tracing::warn!("could not seek in {}: {error}", path.display());
        return String::new();
    }
    let mut bytes = Vec::with_capacity(len.min(LOG_TAIL_BYTES) as usize);
    if let Err(error) = file.read_to_end(&mut bytes).await {
        tracing::warn!("could not read {}: {error}", path.display());
        return String::new();
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

/// Reads the newest fresh crash report in `dir`, if there is one.
async fn read_fresh_crash_report(dir: &Path) -> Option<String> {
    let mut entries = tokio::fs::read_dir(dir).await.ok()?;
    let now = SystemTime::now();
    let mut newest: Option<(SystemTime, PathBuf)> = None;
    while let Ok(Some(entry)) = entries.next_entry().await {
        let path = entry.path();
        let metadata = match entry.metadata().await {
            Ok(metadata) => metadata,
            Err(_) => continue,
        };
        if !metadata.is_file() {
            continue;
        }
        let modified = match metadata.modified() {
            Ok(modified) => modified,
            Err(_) => continue,
        };
        // Files with a future timestamp are treated as fresh.
        let fresh = now
            .duration_since(modified)
            .map(|age| age <= CRASH_REPORT_MAX_AGE)
            .unwrap_or(true);
        if !fresh {
            continue;
        }
        if newest.as_ref().is_none_or(|(best, _)| modified > *best) {
            newest = Some((modified, path));
        }
    }
    let (_, path) = newest?;
    match tokio::fs::read_to_string(&path).await {
        Ok(text) => Some(text),
        Err(error) => {
            tracing::warn!("could not read crash report {}: {error}", path.display());
            None
        }
    }
}

/// Returns every rule that matches the log or crash report.
pub fn diagnose(input: &DiagnoseInput) -> Vec<Finding> {
    let mut findings = Vec::new();
    for rule in rules() {
        let Some(line) = find_matching_line(rule, input) else {
            continue;
        };
        findings.push(Finding {
            id: rule.id.clone(),
            severity: rule.severity.clone(),
            title: rule.title.clone(),
            explanation: rule.explanation.clone(),
            evidence: evidence_from(line),
            fix: resolve_fix(rule, line, input),
        });
    }
    // Stable sort: errors before warnings, rule order within each group.
    findings.sort_by_key(|finding| match &finding.severity {
        Severity::Error => 0,
        Severity::Warning => 1,
    });
    findings
}

#[cfg(test)]
mod tests {
    use super::*;

    const OUT_OF_MEMORY_LOG: &str = include_str!("../../tests/fixtures/crash/out_of_memory.log");
    const WRONG_JAVA_LOG: &str = include_str!("../../tests/fixtures/crash/wrong_java.log");
    const MISSING_FABRIC_API_LOG: &str =
        include_str!("../../tests/fixtures/crash/missing_fabric_api.log");
    const MIXIN_FAILURE_LOG: &str = include_str!("../../tests/fixtures/crash/mixin_failure.log");
    const OLD_GRAPHICS_DRIVER_LOG: &str =
        include_str!("../../tests/fixtures/crash/old_graphics_driver.log");

    const CLEAN_LOG: &str = "\
[12:34:56] [main/INFO]: Starting Minecraft 1.21.4
[12:34:57] [Render thread/INFO]: Backend library: LWJGL version 3.3.3
[12:35:00] [Render thread/INFO]: Closing Minecraft
";

    #[test]
    fn out_of_memory_suggests_doubling_memory_capped_at_16384_in_steps_of_512() {
        for (current, expected) in [(4096, 8192), (12000, 16384), (5000, 10240)] {
            let findings = diagnose(&DiagnoseInput {
                log: OUT_OF_MEMORY_LOG,
                crash_report: None,
                memory_max_mb: current,
                installed_mods: &[],
            });
            assert_eq!(findings.len(), 1, "one finding for memory {current}");
            let finding = &findings[0];
            assert_eq!(finding.severity, Severity::Error);
            assert!(
                finding.fix == Some(Fix::RaiseMemory { to_mb: expected }),
                "memory {current} should suggest {expected}: {:?}",
                finding.fix
            );
            assert!(!finding.title.is_empty());
            assert!(!finding.explanation.is_empty());
            assert!(finding.evidence.contains("OutOfMemoryError"));
        }
    }

    #[test]
    fn wrong_java_reads_the_class_file_version() {
        for (class_version, java_major) in [(65, 21), (61, 17), (52, 8)] {
            let log = WRONG_JAVA_LOG.replace("65.0", &format!("{class_version}.0"));
            let findings = diagnose(&DiagnoseInput {
                log: &log,
                crash_report: None,
                memory_max_mb: 4096,
                installed_mods: &[],
            });
            assert_eq!(
                findings.len(),
                1,
                "one finding for class version {class_version}"
            );
            let finding = &findings[0];
            assert_eq!(finding.id, "wrong_java");
            assert!(
                finding.fix == Some(Fix::UseJava { major: java_major }),
                "class version {class_version} should suggest Java {java_major}: {:?}",
                finding.fix
            );
        }
    }

    #[test]
    fn missing_fabric_api_suggests_installing_fabric_api() {
        let findings = diagnose(&DiagnoseInput {
            log: MISSING_FABRIC_API_LOG,
            crash_report: None,
            memory_max_mb: 4096,
            installed_mods: &[],
        });
        assert_eq!(findings.len(), 1);
        let finding = &findings[0];
        assert_eq!(finding.id, "missing_fabric_api");
        assert_eq!(
            finding.fix,
            Some(Fix::InstallMod {
                project: "fabric-api".to_string()
            })
        );
    }

    #[test]
    fn mixin_failure_names_the_mod_and_finds_its_file() {
        let installed = vec![
            "sodium-0.5.11.jar".to_string(),
            "ExampleMod-1.2.3.jar".to_string(),
        ];
        let findings = diagnose(&DiagnoseInput {
            log: MIXIN_FAILURE_LOG,
            crash_report: None,
            memory_max_mb: 4096,
            installed_mods: &installed,
        });
        assert_eq!(findings.len(), 1);
        let finding = &findings[0];
        assert_eq!(finding.id, "mixin_failure");
        assert_eq!(
            finding.fix,
            Some(Fix::DisableMod {
                file_name: "ExampleMod-1.2.3.jar".to_string()
            }),
            "the installed file containing the mod id should be picked"
        );

        // No installed file matches the mod id: explain it without a fix.
        let unrelated = vec!["sodium-0.5.11.jar".to_string()];
        let findings = diagnose(&DiagnoseInput {
            log: MIXIN_FAILURE_LOG,
            crash_report: None,
            memory_max_mb: 4096,
            installed_mods: &unrelated,
        });
        assert_eq!(findings.len(), 1);
        assert_eq!(findings[0].fix, None);
    }

    #[test]
    fn old_graphics_driver_error_gives_an_explanation_without_a_fix() {
        let findings = diagnose(&DiagnoseInput {
            log: OLD_GRAPHICS_DRIVER_LOG,
            crash_report: None,
            memory_max_mb: 4096,
            installed_mods: &[],
        });
        assert_eq!(findings.len(), 1);
        let finding = &findings[0];
        assert_eq!(finding.id, "old_graphics_driver");
        assert_eq!(finding.fix, None);
        assert!(!finding.explanation.is_empty());
        assert!(finding.evidence.contains("GLFW error 65542"));
    }

    #[test]
    fn clean_log_gives_no_findings() {
        let findings = diagnose(&DiagnoseInput {
            log: CLEAN_LOG,
            crash_report: None,
            memory_max_mb: 4096,
            installed_mods: &["sodium-0.5.11.jar".to_string()],
        });
        assert!(
            findings.is_empty(),
            "clean log should not find anything: {findings:?}"
        );
    }

    #[test]
    fn crash_report_text_is_searched_too() {
        let findings = diagnose(&DiagnoseInput {
            log: CLEAN_LOG,
            crash_report: Some(OLD_GRAPHICS_DRIVER_LOG),
            memory_max_mb: 4096,
            installed_mods: &[],
        });
        assert_eq!(findings.len(), 1);
        assert_eq!(findings[0].id, "old_graphics_driver");
    }

    #[test]
    fn five_megabyte_log_with_one_match_returns_that_one_finding() {
        let mut log = String::with_capacity(5 * 1024 * 1024 + 256);
        let line = "[12:34:56] [main/INFO]: normal startup line with some detail\n";
        while log.len() < 5 * 1024 * 1024 {
            log.push_str(line);
        }
        log.push_str("java.lang.OutOfMemoryError: Java heap space\n");

        let findings = diagnose(&DiagnoseInput {
            log: &log,
            crash_report: None,
            memory_max_mb: 4096,
            installed_mods: &[],
        });
        assert_eq!(findings.len(), 1);
        assert_eq!(findings[0].id, "out_of_memory");
        assert!(findings[0].evidence.contains("OutOfMemoryError"));
        assert!(findings[0].evidence.chars().count() <= 200);
    }

    #[test]
    fn fixes_serialize_with_camel_case_fields() {
        let raise = serde_json::to_value(Fix::RaiseMemory { to_mb: 8192 }).unwrap();
        assert_eq!(
            raise,
            serde_json::json!({ "kind": "raiseMemory", "toMb": 8192 })
        );
        let disable = serde_json::to_value(Fix::DisableMod {
            file_name: "ExampleMod.jar".to_string(),
        })
        .unwrap();
        assert_eq!(
            disable,
            serde_json::json!({ "kind": "disableMod", "fileName": "ExampleMod.jar" })
        );
        let open = serde_json::to_value(Fix::OpenJavaSettings).unwrap();
        assert_eq!(open, serde_json::json!({ "kind": "openJavaSettings" }));
    }

    #[tokio::test]
    async fn huge_log_returns_only_the_last_two_mib_ending_with_the_final_line() {
        let temp = tempfile::tempdir().unwrap();
        let logs = temp.path().join("logs");
        tokio::fs::create_dir_all(&logs).await.unwrap();
        let file = logs.join("latest.log");

        let padding = "old line with some filler text to grow the log file\n";
        let mut content = String::with_capacity(3 * 1024 * 1024 + 256);
        content.push_str("START OF THE LOG THAT MUST BE CUT OFF\n");
        while content.len() < 3 * 1024 * 1024 {
            content.push_str(padding);
        }
        content.push_str("java.lang.OutOfMemoryError: Java heap space\n");
        tokio::fs::write(&file, &content).await.unwrap();

        let (log, report) = read_run_files(temp.path()).await;
        assert_eq!(report, None);
        assert!(log.len() as u64 <= 2 * 1024 * 1024);
        assert!(!log.contains("START OF THE LOG THAT MUST BE CUT OFF"));
        assert!(log.ends_with("java.lang.OutOfMemoryError: Java heap space\n"));
    }

    #[tokio::test]
    async fn stale_crash_report_is_ignored() {
        use std::time::{Duration, SystemTime};

        let temp = tempfile::tempdir().unwrap();
        let crash_dir = temp.path().join("crash-reports");
        std::fs::create_dir_all(&crash_dir).unwrap();

        let stale = crash_dir.join("crash-old.txt");
        std::fs::write(&stale, OLD_GRAPHICS_DRIVER_LOG).unwrap();
        let handle = std::fs::OpenOptions::new()
            .write(true)
            .open(&stale)
            .unwrap();
        handle
            .set_modified(SystemTime::now() - Duration::from_secs(60 * 60))
            .unwrap();
        drop(handle);

        let (log, report) = read_run_files(temp.path()).await;
        assert_eq!(log, "");
        assert_eq!(report, None);

        // A crash report written just now is included.
        let fresh = crash_dir.join("crash-new.txt");
        std::fs::write(&fresh, OLD_GRAPHICS_DRIVER_LOG).unwrap();
        let (_, report) = read_run_files(temp.path()).await;
        assert!(
            report
                .expect("fresh crash report should be read")
                .contains("GLFW error 65542")
        );
    }

    #[tokio::test]
    async fn missing_files_give_empty_results() {
        let temp = tempfile::tempdir().unwrap();
        let (log, report) = read_run_files(temp.path()).await;
        assert_eq!(log, "");
        assert_eq!(report, None);
    }
}
