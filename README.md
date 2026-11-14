# AtomicMC

A Minecraft: Java Edition launcher for Windows, built with **Tauri v2** (Rust backend) and **React + TypeScript** (frontend). Instances, versions, mod loaders (Fabric/Quilt), mods from Modrinth, worlds, screenshots — modeled on Prism Launcher.

## Getting started

Requirements: **Rust** (stable), **Node.js 20+**, and on Windows the
[WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (preinstalled on Windows 11).

```powershell
npm install
npm run tauri dev      # run the launcher in development mode
npm run tauri build    # build the Windows installer (NSIS)
```

`cargo check` / `cargo test` run inside `src-tauri/`; `npm run build` type-checks and builds the frontend.

## Project layout

```
src/                  # React frontend (pages, components, lib wrappers, i18n)
src-tauri/src/        # Rust backend (meta, download, install, instance, launch,
                      #   auth, java, loaders, mods, packs, extras, config, paths)
```

All launcher data lives in `%APPDATA%\AtomicMC` (`config.json`, `accounts.json`, `instances/`, shared `meta/ libraries/ assets/ versions/ runtimes/` caches). No secrets are stored in code.

## Themes, accent color, languages

- **Theme (dark default / light)** and a **custom accent color** are picked on the Settings page and remembered in `localStorage` (`src/lib/theme.ts`); the accent overrides the `--primary`/`--ring` CSS variables in `src/index.css`.
- **Languages** use a small custom i18n setup in `src/i18n/`:
  - `en.ts` holds the complete English dictionary (the source of truth),
  - `index.tsx` provides `<I18nProvider>` + `useI18n().t("key")` and remembers the language.
- **To add a language:** create `src/i18n/<code>.ts` exporting `const <code>: Partial<Dictionary> = { ... }`, then register it in `dictionaries` and `LANGUAGES` in `src/i18n/index.tsx`. Missing keys fall back to English, so a translation can start incomplete. Components adopt it gradually — call `useI18n()` and replace hardcoded strings with `t()` keys.

## Instance icons, notes and play time

- Each instance can use a **built-in icon** (the set lives in `src/components/instances/InstanceIcon.tsx`), **no icon**, or an **uploaded image** (stored as `instances/<id>/icon.png|jpg|...` next to `instance.json`, max 2 MB, served to the UI as a base64 data URL).
- Instances can carry free-form **notes** (edited in the settings dialog, shown on the card).
- **Last played / total play time** are recorded by the launcher: "last played" when a game starts, session duration is added when it exits (`instance::record_play`). Times are launcher-managed — user edits to `instance.json` through the UI can't overwrite them.

## Launcher auto-update (Tauri updater plugin)

The launcher checks a JSON feed for newer releases, downloads the signed installer, verifies the signature, installs it and restarts. Users trigger it from **About → Check for updates**. Configuration lives in `src-tauri/tauri.conf.json`:

```json
"plugins": { "updater": { "endpoints": [...], "pubkey": "..." } }
```

### 1. Generate the signing keys (once)

Tauri signs update packages with a minisign key pair. The **private key stays with you** (never commit it); the **public key goes into `tauri.conf.json`** so installed launchers can verify downloads.

```powershell
npm run tauri signer generate -w $HOME\.tauri\atomicmc.key
```

- This writes the private key to `~/.tauri/atomicmc.key` (asking for an optional password) and prints + saves the public key as `~/.tauri/atomicmc.key.pub`.
- Copy the **public key** (the base64 string inside `.pub`) into `plugins.updater.pubkey` in `src-tauri/tauri.conf.json`, replacing the placeholder. Until that is done, update checks will fail with a signature error — that is expected.

### 2. Build a release

The build must be able to sign the updater artifacts, so the private key is passed through environment variables:

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = "$HOME\.tauri\atomicmc.key"   # path or file contents
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "your-key-password"  # empty string if none
npm run tauri build
```

Because the bundle target is **NSIS** (Windows 10/11, per-user install), you get in `src-tauri/target/release/bundle/nsis/`:

- `AtomicMC_<version>_x64-setup.exe` — the installer users download,
- `...setup.exe.sig` — the signature the updater verifies against the public key,
- `...updater.zip` + `.sig` or the raw artifacts, depending on Tauri version — the updater package.

Also make sure `version` in `src-tauri/tauri.conf.json` (and `Cargo.toml` / `package.json`) is bumped for the release — the updater compares versions.

### 3. Publish the release on GitHub

The feed URL in `tauri.conf.json` points at
`https://github.com/venemousDEV/AtomicMC/releases/latest/download/latest.json` — GitHub redirects that to the `latest.json` asset of the newest release, so **updating means only publishing a new release**.

1. Create a GitHub release tagged `v<version>` (e.g. `v0.2.0`), matching the version in `tauri.conf.json`.
2. Upload as release assets:
   - the NSIS `*-setup.exe` **and** its `*.sig` file,
   - any updater package (`*updater.zip` / `.AppImage` style artifacts) **and** its `.sig`,
   - a `latest.json` file describing the release (see below).
3. Put the release notes into `latest.json`'s `notes` too (users see them in the launcher).

`latest.json` looks like this (the `signature` value is the **contents** of the matching `.sig` file):

```json
{
  "version": "0.2.0",
  "pub_date": "2026-11-14T12:00:00Z",
  "platforms": {
    "windows-x86_64": {
      "signature": "the contents of AtomicMC_0.2.0_x64-setup.exe.sig",
      "url": "https://github.com/venemousDEV/AtomicMC/releases/download/v0.2.0/AtomicMC_0.2.0_x64-setup.exe"
    }
  }
}
```

The updater can also be driven by GitHub Actions with [`tauri-apps/tauri-action`](https://github.com/tauri-apps/tauri-action), which builds the installers, generates `latest.json` and creates the release automatically — it needs the same `TAURI_SIGNING_PRIVATE_KEY(_PASSWORD)` secrets.

### Testing the updater locally

Serve a fake feed by temporarily pointing `plugins.updater.endpoints` at a local `latest.json` (e.g. `http://127.0.0.1:8000/latest.json`) and run `python -m http.server` from the folder containing it, the signed installer and its `.sig`. Bump the local version above the running one to see the full download → install → restart flow.

## Roadmap

Track what is done and what's next in `PROGRESS.md`.
