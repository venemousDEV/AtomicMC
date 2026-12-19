# AtomicMC

AtomicMC is a fast, local-first **Minecraft: Java Edition launcher for Windows 10 and 11**. It keeps each Minecraft setup in its own isolated instance and provides the tools needed to install versions, manage Java and mod loaders, browse Modrinth, organize worlds, and launch games without relying on a cloud account.

AtomicMC is built with **Tauri v2**, a **Rust** backend, and a **React + TypeScript** frontend. It is currently under active development.

> **Current platform:** Windows 10/11
>
> **Current account support:** Offline accounts
>
> **Current mod loaders:** Fabric and Quilt

## Features

### Instances and organization

- Create any number of isolated Minecraft instances.
- Edit, duplicate, delete, launch, and install versions for each instance.
- Organize instances into named groups and move them between groups with drag and drop.
- Give instances a built-in icon, a custom image, or no icon.
- Add instance notes and automatically track the last-played time and total play time.
- Configure memory allocation, Java runtime, JVM arguments, environment variables, and pre-launch/post-exit commands.

### Minecraft versions and installation

- Browse the complete Mojang version list, including releases, snapshots, and older versions.
- Search and filter versions before creating an instance.
- Install Minecraft with verified SHA-1 downloads.
- Reuse shared libraries, assets, version metadata, and runtime files across instances.
- Continue using cached metadata and files when Mojang cannot be reached.
- Cancel long-running version, Java, and modpack installations.

### Accounts and Java

- Create and manage offline Minecraft accounts.
- Select a default account used when launching instances.
- Automatically detect installed Java runtimes and choose a compatible version.
- Download a suitable Java runtime when no compatible local runtime is available.
- Run Minecraft with the correct arguments for both modern and older version formats.

### Mods, loaders, and modpacks

- Install and launch Fabric and Quilt modded instances.
- Search Modrinth by project type, loader, Minecraft version, category, or text.
- Install mods and their required dependencies automatically.
- Enable, disable, and remove installed mods and other Modrinth content.
- Manage resource packs, shaders, plugins, and datapacks.
- Import Modrinth `.mrpack` files and Prism-style modpacks.
- Export instances as Modrinth `.mrpack` files or AtomicMC `.zip` archives.

### Worlds and game utilities

- Browse, open, back up, and delete saved worlds.
- View screenshots in an in-app gallery and delete or open individual images.
- Edit the multiplayer server list without leaving the launcher.
- Enable or disable resource packs and shader packs.
- Open instance folders and other validated game files from the interface.

### Interface and performance

- Use a clean dark or light theme with a configurable accent color.
- Navigate long version, mod, Modrinth, screenshot, world, and game-log lists without rendering every row at once.
- Collect live game output in batches so the launcher stays responsive while Minecraft is starting or generating logs.
- Limit high-frequency progress updates while still showing stage changes and final totals.
- Cache frequently used Mojang, loader, Modrinth, and Java metadata for faster repeat actions.
- Keep the screenshot gallery light: only the visible pictures are loaded, and recent ones are remembered.
- Use an internationalization system ready for additional languages; English is currently included.

### Launcher updates

- Check for new AtomicMC releases from inside the app.
- Download, verify, install, and restart into an update without leaving the launcher.

## Technology

| Area | Technology |
| --- | --- |
| Desktop shell | Tauri v2 |
| Backend | Rust, Tokio, Reqwest, Serde |
| Frontend | React, TypeScript, Vite |
| UI | Tailwind CSS, shadcn/ui, Radix UI, Lucide |
| Storage | JSON files and folders on disk |
| Virtualization | TanStack Virtual |

## Getting started

### Requirements

- Windows 10 or 11
- [Rust](https://www.rust-lang.org/tools/install) stable toolchain
- [Node.js](https://nodejs.org/) 20 or newer
- [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (already installed on most Windows 11 systems)

### Run in development

```powershell
npm install
npm run tauri dev
```

The React development server and Rust backend start together.

### Build the frontend

```powershell
npm run build
```

### Run backend checks

```powershell
cd src-tauri
cargo fmt --all -- --check
cargo check
cargo test
```

### Build the Windows installer

```powershell
npm run tauri build
```

The NSIS installer is created under:

```text
src-tauri/target/release/bundle/nsis/
```

To write a `SHA256SUMS.txt` next to an installer before publishing it:

```powershell
.\scripts\release-hash.ps1 .\src-tauri\target\release\bundle\nsis\atomicmc_0.1.0_x64-setup.exe
```

### Official download

AtomicMC is only distributed on the official GitHub Releases page:

https://github.com/venemousDEV/AtomicMC/releases

Download the installer from that page, not from anywhere else. To check the
file was not changed after it was published, compare its SHA-256 hash with
the one in the `SHA256SUMS.txt` published with the same release:

```powershell
Get-FileHash -Algorithm SHA256 .\atomicmc_0.1.0_x64-setup.exe
```

The hash printed by `Get-FileHash` must match the hash in `SHA256SUMS.txt`.
Windows may show a SmartScreen warning the first time you run the installer;
see [`docs/signing.md`](signing.md) for why.

## Local data

Launcher data is stored under `%APPDATA%\AtomicMC` by default:

```text
%APPDATA%\AtomicMC/
├── config.json          # Global launcher defaults
├── accounts.json        # Account metadata
├── meta/                # Cached Mojang metadata
├── libraries/           # Shared Minecraft libraries
├── assets/              # Shared Minecraft assets
├── versions/            # Cached version metadata and client jars
├── runtimes/            # Downloaded Java runtimes
└── instances/
    └── <instance-id>/
        ├── instance.json
        └── minecraft/    # Saves, mods, resource packs, screenshots, ...
```

AtomicMC does not use a database. Instance and launcher files remain local to the machine, while Minecraft metadata, Java runtimes, mods, and modpacks are downloaded from their respective services when needed.

## Project layout

```text
src/
├── components/          # Reusable UI and instance dialogs
├── hooks/               # Shared React hooks and external stores
├── i18n/                # Translation dictionaries
├── lib/                 # Typed Tauri command and event wrappers
└── pages/               # Instances, accounts, settings, and about pages

src-tauri/src/
├── auth/                # Offline account support
├── cache.rs             # Bounded in-memory TTL cache
├── download/            # Parallel, verified download engine
├── extras/              # Worlds, screenshots, servers, and packs
├── instance/            # Instance model, groups, and icons
├── java/                # Java detection and runtime downloads
├── launch/              # Classpath, arguments, and process management
├── loaders/             # Fabric and Quilt metadata
├── meta/                # Mojang manifests and version metadata
├── mods/                # Modrinth client and installed-mod management
└── packs/               # Modpack import and export
```

## Current limitations

- AtomicMC currently supports Windows only.
- Microsoft account authentication is planned but not implemented yet.
- Forge and NeoForge support are planned but not implemented yet.
- Publishing automatic updates requires a valid Tauri updater public key and release configuration in `src-tauri/tauri.conf.json`.

## Roadmap

Development progress and planned work are tracked in [`PROGRESS.md`](PROGRESS.md).
