//! Rule evaluation for Mojang's conditional Structures (`rules`).
//!
//! Rules appear on libraries, on list entries inside `arguments`, and inside
//! extract options. A rule is a condition (which OS/arch, which features)
//! plus an action (`allow` or `disallow`). Evaluation happens against the
//! environment the launcher runs on; Windows is the only target for now.

use serde::{Deserialize, Serialize};

/// What a matching rule decides: `"allow"` or `"disallow"`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RuleAction {
    /// Show/use the thing the rule is attached to.
    Allow,
    /// Hide/skip the thing the rule is attached to.
    Disallow,
}

/// The `os` condition of a rule: `"osx"`, `"linux"`, `"windows"`, and an
/// optional arch (`"x86"` = 32-bit). Absent fields mean "any".
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OsRule {
    /// OS name the rule is limited to, or null/absent for any OS.
    pub name: Option<String>,
    /// CPU arch the rule is limited to, or null/absent for any arch.
    pub arch: Option<String>,
}

/// One rule object in a `rules` array.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Rule {
    /// What happens when this rule matches.
    pub action: RuleAction,
    /// OS/arch condition, or none (matches everything).
    #[serde(default)]
    pub os: Option<OsRule>,
    /// Feature conditions (`is_demo_user`, `has_custom_resolution`, ...).
    /// The launcher supports none of these features yet, so any rule that
    /// requires one is treated as not matching. The value meaning is
    /// `true`/`false` per feature; we keep them opaque.
    #[serde(default)]
    pub features: serde_json::Map<String, serde_json::Value>,
}

/// The `os.name` value Mojang uses for the machine we are running on.
pub fn current_os_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

/// The `os.arch` value Mojang's rules expect for our process bitness.
/// Mojang only ever says `"x86"` (runs on 32-bit) — nothing that a rule can
/// list matches ARM machines until Mojang defines an `arch` value for them.
pub fn current_arch() -> &'static str {
    if cfg!(target_arch = "x86") {
        "x86"
    } else {
        "x86_64"
    }
}

/// Evaluates a `rules` array against THIS machine's environment:
/// `true` means the thing the rules are attached to should be used.
pub fn evaluate_rules(rules: &[Rule]) -> bool {
    evaluate_rules_for(rules, current_os_name(), current_arch())
}

/// The rule algorithm, separated from the environment so tests can pass
/// simulated values:
///
/// - No rules at all: the thing always applies.
/// - Rules run top to bottom; every matching rule overwrites the running
///   decision with its action. The LAST matching rule wins.
/// - A rule whose conditions don't match is skipped.
///
/// This matches what Prism/MultiMC implemented, and the real manifest data
/// uses it too (e.g. `[allow, disallow-osx]` means "everything except macOS").
fn evaluate_rules_for(rules: &[Rule], current_os: &str, current_arch: &str) -> bool {
    if rules.is_empty() {
        return true;
    }
    let mut allowed = false;
    for rule in rules {
        if rule_applies_for(rule, current_os, current_arch) {
            allowed = rule.action == RuleAction::Allow;
        }
    }
    allowed
}

/// True when one rule's own conditions match the given environment.
fn rule_applies_for(rule: &Rule, current_os: &str, current_arch: &str) -> bool {
    if let Some(os) = &rule.os {
        if let Some(name) = &os.name {
            if name != current_os {
                return false;
            }
        }
        if let Some(arch) = &os.arch {
            if arch != current_arch {
                return false;
            }
        }
    }
    // Feature rules can never match: we don't implement any feature yet
    // (demo mode, custom resolution, quick play, ...).
    if !rule.features.is_empty() {
        return false;
    }
    true
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    // Tiny helpers: build rules from JSON inline, avoiding verbose structs.
    fn parse_rule(json: serde_json::Value) -> Rule {
        serde_json::from_value(json).expect("test rule should parse")
    }

    #[test]
    fn no_rules_means_allow() {
        assert!(evaluate_rules(&[]));
    }

    #[test]
    fn plain_allow_and_disallow() {
        // [allow] -> applies everywhere. [disallow] -> applies nowhere.
        let allow = vec![parse_rule(json!({ "action": "allow" }))];
        let disallow = vec![parse_rule(json!({ "action": "disallow" }))];

        assert!(evaluate_rules_for(&allow, "windows", "x86_64"));
        assert!(!evaluate_rules_for(&disallow, "windows", "x86_64"));
        assert!(evaluate_rules_for(&allow, "linux", "x86_64"));
    }

    #[test]
    fn allow_rules_respect_os() {
        let only_osx = vec![parse_rule(
            json!({ "action": "allow", "os": { "name": "osx" } }),
        )];
        assert!(!evaluate_rules_for(&only_osx, "windows", "x86_64"));
        assert!(evaluate_rules_for(&only_osx, "osx", "x86_64"));
    }

    #[test]
    fn disallow_rules_respect_os() {
        // The classic "everything except macOS" pattern from 1.8.9's lwjgl.
        let no_osx = vec![
            parse_rule(json!({ "action": "allow" })),
            parse_rule(json!({ "action": "disallow", "os": { "name": "osx" } })),
        ];
        assert!(evaluate_rules_for(&no_osx, "windows", "x86_64"));
        assert!(evaluate_rules_for(&no_osx, "linux", "x86_64"));
        assert!(!evaluate_rules_for(&no_osx, "osx", "x86_64"));
    }

    #[test]
    fn last_matching_rule_wins() {
        // allow-everything listed after the disallow -> allow wins again.
        let allow_wins = vec![
            parse_rule(json!({ "action": "disallow", "os": { "name": "windows" } })),
            parse_rule(json!({ "action": "allow" })),
        ];
        assert!(evaluate_rules_for(&allow_wins, "windows", "x86_64"));
    }

    #[test]
    fn arch_rules_match_by_bitness() {
        // Mojang's real usage: os.arch "x86" = 32-bit only.
        let only_32bit = vec![parse_rule(
            json!({ "action": "allow", "os": { "arch": "x86" } }),
        )];
        assert!(evaluate_rules_for(&only_32bit, "windows", "x86"));
        assert!(!evaluate_rules_for(&only_32bit, "windows", "x86_64"));
    }

    #[test]
    fn os_comes_with_arch_in_order() {
        // Both conditions must hold at once.
        let rule = vec![parse_rule(
            json!({ "action": "allow", "os": { "name": "windows", "arch": "x86" } }),
        )];
        assert!(evaluate_rules_for(&rule, "windows", "x86"));
        assert!(!evaluate_rules_for(&rule, "windows", "x86_64"));
        assert!(!evaluate_rules_for(&rule, "linux", "x86"));
    }

    #[test]
    fn feature_rules_never_match_until_supported() {
        let demo = vec![parse_rule(json!(
            { "action": "allow", "features": { "is_demo_user": true } }
        ))];
        assert!(!evaluate_rules_for(&demo, "windows", "x86_64"));

        // An empty features object is not a restriction.
        let empty_features = vec![parse_rule(json!(
            { "action": "allow", "features": {} }
        ))];
        assert!(evaluate_rules_for(&empty_features, "windows", "x86_64"));
    }

    #[test]
    fn unknown_action_is_a_parse_error() {
        let result =
            serde_json::from_value::<Rule>(json!({ "action": "explode", "os": { "name": "osx" } }));
        assert!(result.is_err());
    }
}
