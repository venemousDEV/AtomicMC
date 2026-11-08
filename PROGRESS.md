# Progress

- Phase 0: Rust backend skeleton set up — module folders (meta, download, instance, launch, auth, java, loaders, mods), AppError (thiserror, serializable), paths.rs (%APPDATA%/AtomicMC folders with create-on-first-use), tracing logging to console + root/logs/atomicmc.log, and a registered `get_app_info` command. cargo check clean, 3 tests pass, npm run build ok.
- Phase 0: Frontend shell — Tailwind CSS v4 + shadcn/ui (dark theme default via `dark` class on html), react-router (HashRouter) with sidebar layout and Instances/Accounts/Settings/About pages, Instances empty state with placeholder "Create instance" button, About page shows live `get_app_info` result. npm run build clean.
