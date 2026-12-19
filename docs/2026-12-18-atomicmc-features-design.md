# AtomicMC feature set: design

Status: agreed in chat, Dec 18 2026. Implemented by `docs/superpowers/plans/2026-12-18-atomicmc-features.md`.

## Goal

Make AtomicMC the launcher that **never breaks** things, **feels like a game**, and **gets your skin to your friends**, while staying free, Windows-only and offline-account friendly. Prism-style parity is not the attraction; these features are.

## What is in

| Feature | What the user gets | Decisions |
|---|---|---|
| Time Machine | Automatic snapshots of an instance before risky changes; a visual timeline; one-click restore | Scope is a user option with three levels: **mods and configs only**, **plus the last 5 sessions of each world**, **everything always**. Default: mods and configs only. Global default plus per-instance override. The screen shows disk use. Restore always makes a safety snapshot first. |
| Crash Doctor | After a crash, a plain-English explanation and a one-click fix | Rule-based and local (no AI, no network). Rules are data (`rules.json`), so adding one is a JSON edit plus a test log. |
| Local skin library | Import skins, keep a library, assign one to an offline account | Skins in the library are visible only to the player unless the account is an Ely.by/authlib account. Applying a skin to an offline account is a **spike**: it must be checked by hand in the game. |
| Ely.by / authlib-injector accounts | Skins that other players can see on supporting servers | Account type `authlib`, tokens in Windows Credential Manager, authlib-injector jar downloaded and SHA-256 verified. |
| Cross-instance sharing | Share saves, resource packs, shader packs, options and the server list between instances | Folders are shared through NTFS junctions; `options.txt` and `servers.dat` are copied (newest wins). Two running instances may not share the same folders. |
| Desktop shortcuts | A shortcut that launches one instance with no launcher window | `atomicmc.exe --launch <instance-id>`; the launcher runs headless and exits when the game exits. |
| Faster, sturdier downloads | Multi-part downloads, mirror list with fallback, proxy, offline mode | Mirrors only for files that have an expected hash. Resume works for single-stream downloads only. |
| Trust | One official download page, published SHA-256 | Installer ships unsigned at first; code signing is added when there is budget. |

## What is out (parked on purpose)

P2P hosting, shared-instance links, Big Picture (gamepad) mode, theme store, Glass/blurred themes, mod sandboxing, AI crash analysis.

## Architecture

Two parallel tracks with disjoint files so two agents can work at once.

- **Track A (opencode):** everything except the two engines below, plus all wiring and UI.
- **Track B (second agent):** two pure Rust engines that know nothing about Tauri or the UI: `time_machine` and `skins`. Their public signatures are fixed by stub files that Track A creates first (Task A1).

The existing Rust conventions stay: functions take explicit paths, `AppError`, `tokio::fs`, pure helpers in `paths.rs`, tests with `tempfile`, camelCase JSON. The existing UI rules in `DESIGN.md` stay (solid surfaces, tokens, 4/8 grid, states for every list).

## Known risks

1. **Offline skins in game.** The vanilla client does not fetch skins for offline UUIDs. The plan overrides the default skin textures with a generated resource pack. This must be confirmed by hand; fallback is an authlib-injector local skin server (not planned unless the check fails).
2. **Junction safety.** Anything that walks an instance folder (delete, duplicate, export, snapshot) must not follow junctions into shared folders.
3. **Updater key.** `tauri.conf.json` still has `REPLACE_WITH_YOUR_UPDATER_PUBLIC_KEY`; updates cannot work until a real key is set.
