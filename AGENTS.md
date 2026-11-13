# AGENTS.md

## Project

A Minecraft: Java Edition launcher for Windows, modeled on Prism Launcher.
Working name: **AtomicMC** (keep the name in one config constant).

The developer is a **beginner**. Explain what you changed and why in plain language, and keep the explanation short
keep code simple and well commented, and never make big unexplained changes.

## Tech stack

- Shell: **Tauri v2**
- Backend: **Rust** (stable), async with `tokio`, HTTP with `reqwest`
- Frontend: **React + TypeScript + Vite**, Tailwind CSS, shadcn/ui, react-router
- Data: JSON files on disk (no database), via `serde` / `serde_json`
- Errors: `thiserror` for typed errors, `anyhow` only in top-level glue
- Logging: `tracing`
- Target platform: **Windows 10/11 only** for now (keep paths and process code
  behind small modules so other OSes can be added later)

## Folder layout

```
src-tauri/src/
  main.rs / lib.rs   # app setup, registers commands
  commands.rs        # thin Tauri commands; no business logic here
  error.rs           # AppError type, serializable to the frontend
  paths.rs           # all app data directories in one place
  meta/              # Mojang version manifest, version JSON models, rules
  download/          # parallel downloader with SHA1 verification + progress
  instance/          # instance model, storage, install, copy/import/export
  launch/            # classpath, argument building, natives, process spawn
  auth/              # offline accounts, Microsoft accounts, token storage
  java/              # detect and download Java runtimes
  loaders/           # Fabric, Quilt, Forge, NeoForge
  mods/              # Modrinth, CurseForge, modpacks, mod management
src/
  pages/  components/  lib/  hooks/
```

Business logic lives in the Rust modules. Tauri commands only validate input, call
the module, and return the result. The frontend never touches the filesystem directly.

## Data locations

Use one root folder, resolved in `paths.rs` (default: the OS app data dir, for
example `%APPDATA%/AtomicMC`):

```
config.json            # launcher settings
accounts.json          # account metadata (tokens go in Windows Credential Manager)
meta/                  # cached manifests
libraries/  assets/  versions/  runtimes/   # shared caches
instances/<id>/instance.json
instances/<id>/minecraft/   # the game directory (saves, mods, config, ...)
```

## Rules for working in this repo

1. **One task at a time.** Do only what the prompt asks. Do not start later phases.
2. **Read before writing.** Inspect the existing code and follow its patterns.
3. **After every change run:** `cargo check`, `cargo test` (in `src-tauri`) and
   `npm run build`. Fix all errors and warnings you introduced. Report the results.
4. **Never invent APIs.** If unsure about a crate API or Mojang/Modrinth/CurseForge
   response format, check the crate docs or the real response, don't guess.
5. **Add tests** for pure logic: rule evaluation, argument building, offline UUID,
   hash verification, version parsing.
6. **No secrets in code.** API keys and client IDs go in a config file or env var,
   and are documented in README.md.
7. **Don't add dependencies casually.** Say why a new crate or package is needed.
8. **Don't delete or rewrite working code** unless the prompt says so.
9. At the end of each task, give a short summary: files changed, how to test it
   manually, and anything left undone.
10. Don't run `git commit` or `git push`unless specifically told to do so.

## Code style

- Rust: `cargo fmt` formatting, no `unwrap()` / `expect()` outside tests; propagate errors.
- Public functions get a one-line doc comment.
- All filesystem and network work is `async` and must not block the UI.
- Long operations (downloads, installs, launches) report progress by emitting
  Tauri events, and are cancellable where reasonable.
- TypeScript: strict mode, no `any`, small components, one component per file.
- UI: dark theme by default, clean modern look, consistent spacing, loading and
  error states for every async action, human-readable error messages.

## Minecraft-specific knowledge (do not get these wrong)

- Version manifest: `https://piston-meta.mojang.com/mc/game/version_manifest_v2.json`
- Libraries come from the URLs given in each version JSON; assets from
  `https://resources.download.minecraft.net/<first 2 hash chars>/<hash>`
- Library `rules` (os, features) must be evaluated; only include what applies to Windows.
- Old versions use `minecraftArguments` (a string); new ones use `arguments`
  (`jvm` and `game` arrays with conditional rules). Support both.
- Natives must be extracted to a per-launch natives directory (older versions).
- Required Java comes from the version JSON `javaVersion.majorVersion`
  (8, 17, 21, ...).
- **Offline accounts:** username 3-16 chars (letters, digits, underscore). UUID is a
  name-based **version 3 (MD5)** UUID of the string `OfflinePlayer:<username>`.
  Launch with `--username <name> --uuid <uuid> --accessToken 0 --userType legacy`.
- Microsoft login: device code flow, then Xbox Live, then XSTS, then Minecraft
  services. The Azure client ID is a placeholder config value until the developer
  registers one.

## Roadmap (do phases in order, only when asked)

0. Project setup and UI shell
1. Version metadata, instance model, instance UI
2. Download engine and version installation
3. Offline accounts and launching the game
4. Java detection and management
5. Microsoft accounts
6. Mod loaders (Fabric, Quilt, then Forge, NeoForge)
7. Mods and modpacks (Modrinth, CurseForge, import/export)
8. Extras (groups, worlds, screenshots, servers, themes, updater, installer)
9. Testing and polish

Track progress in `PROGRESS.md`: after each task, add one line describing what was
completed.
