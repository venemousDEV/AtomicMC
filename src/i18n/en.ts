// The English dictionary. This is the *complete* list of translated strings:
// every other language file fills in as many of these keys as it has and
// falls back to English for the rest (see i18n/index.tsx).
//
// Keys are namespaced by area, e.g. "nav." for the sidebar, "settings." for
// the Settings page. To add a string: add a key here, use `t("key")` in the
// component, and (when translating) add the same key to the new dictionary.

export const en = {
  // Sidebar navigation.
  "nav.instances": "Instances",
  "nav.accounts": "Accounts",
  "nav.settings": "Settings",
  "nav.about": "About",

  // Sidebar footer (default account).
  "sidebar.navigation": "Main navigation",
  "sidebar.noAccount": "No account",
  "sidebar.defaultAccount": "Default account",
  "sidebar.addOneInAccounts": "Add one in Accounts",

  // Custom window title bar buttons.
  "titlebar.minimize": "Minimize",
  "titlebar.maximize": "Maximize",
  "titlebar.restore": "Restore",
  "titlebar.close": "Close",

  // Small words reused on several pages.
  "common.cancel": "Cancel",
  "common.save": "Save",
  "common.retry": "Retry",
  "common.create": "Create",

  // Instances page.
  "instances.title": "Instances",
  "instances.newGroup": "New group",
  "instances.import": "Import",
  "instances.createInstance": "Create instance",
  "instances.loading": "Loading instances…",
  "instances.empty": "No instances yet",
  "instances.couldNotLoad": "Could not load instances",
  "instances.emptyGroup": "Empty group — drag instance cards here",
  "instances.createShortcut": "Create desktop shortcut",
  "instances.shortcutAdded": "Shortcut added to your desktop",
  "instances.shortcutFailed": "Could not create the desktop shortcut",

  // Settings page.
  "settings.title": "Settings",
  "settings.sections.label": "Settings",
  "settings.sections.general": "General",
  "settings.sections.appearance": "Appearance",
  "settings.sections.java": "Java",
  "settings.sections.downloads": "Downloads",
  "settings.sections.data": "Data",

  // Settings — General.
  "settings.general.title": "General settings",
  "settings.general.description": "Global launcher behaviour and interface preferences.",
  "settings.general.language": "Launcher language",
  "settings.general.languageDescription": "Language used for menus, dialogs and messages.",
  "settings.general.fixed": "Fixed",
  "settings.general.defaultView": "Default instance view",
  "settings.general.defaultViewDescription":
    "The layout the Instances page opens with.",
  "settings.general.grid": "Grid",
  "settings.general.list": "List",

  // Settings — Appearance.
  "settings.appearance.title": "Appearance",
  "settings.appearance.description":
    "Theme is saved on this computer and applied immediately.",
  "settings.appearance.theme": "Theme",
  "settings.appearance.systemHint": "Follows Windows",
  "settings.appearance.lightHint": "Bright and crisp",
  "settings.appearance.darkHint": "Dark and calm",
  "settings.appearance.reduceMotion": "Reduce animations",
  "settings.appearance.reduceMotionDescription":
    "Turns off sliding transitions and motion effects across the launcher.",
  "settings.theme.system": "System",
  "settings.theme.dark": "Dark",
  "settings.theme.light": "Light",

  // Settings — Java and memory (defaults for new instances).
  "settings.java.title": "Java and memory",
  "settings.java.description":
    "Default memory for new instances and the Java runtimes found on this computer.",
  "settings.java.runtimes": "Detected Java runtimes",
  "settings.java.runtimesDescription":
    "Java installations the launcher can use when starting the game.",
  "settings.java.detect": "Detect",
  "settings.java.detecting": "Detecting…",
  "settings.java.noRuntimes":
    "No Java runtime found. Install Java 21, then detect again.",
  "settings.java.detectFailed": "Could not detect Java runtimes",
  "settings.defaults.minMemory": "Default minimum memory: {value} MB",
  "settings.defaults.maxMemory": "Default maximum memory: {value} MB",
  "settings.defaults.jvmArgs": "Default extra JVM arguments (space-separated)",

  // Settings — Downloads.
  "settings.downloads.offline": "Work offline",
  "settings.downloads.offlineHelp":
    "Use only files already on this computer and never download anything. Instances you have already downloaded still launch, with no internet needed.",
  "settings.downloads.proxy": "Proxy",
  "settings.downloads.proxyHelp":
    "Route launcher downloads through a proxy. Leave empty to connect directly.",
  "settings.downloads.proxyPlaceholder": "http://127.0.0.1:8080",
  "settings.downloads.proxyInvalid":
    "Use an address that starts with http://, https:// or socks5://, or leave it empty.",
  "settings.downloads.mirrors": "Mirrors",
  "settings.downloads.mirrorsHelp":
    "Mirrors are only used for files that are checked against a hash.",
  "settings.downloads.mirrorFrom": "Mirror {index} from address",
  "settings.downloads.mirrorTo": "Mirror {index} to address",
  "settings.downloads.mirrorFromPlaceholder": "https://cdn.modrinth.com",
  "settings.downloads.mirrorToPlaceholder": "https://mirror.example.com",
  "settings.downloads.addMirror": "Add mirror",
  "settings.downloads.removeMirror": "Remove mirror",
  "settings.downloads.noMirrors": "No mirrors yet.",

  // Settings — Data.
  "settings.data.title": "Data and storage",
  "settings.data.description": "Where the launcher keeps its files.",
  "settings.data.folder": "Launcher folder",
  "settings.data.openFolder": "Open folder",
  "settings.data.couldNotLoad": "Could not load the launcher folder",
  "settings.data.couldNotOpen": "Could not open the launcher folder",
  "settings.data.timeMachine": "Time Machine default",
  "settings.data.timeMachineHelp":
    "How much Time Machine keeps for instances that do not choose their own level.",
  "settings.timeMachine.modsAndConfigs": "Mods and configs only",
  "settings.timeMachine.plusWorlds": "Mods, configs and recent worlds",
  "settings.timeMachine.everything": "Everything, always",

  // Settings — save bar.
  "settings.unsaved.title": "Unsaved changes",
  "settings.unsaved.description": "Save or discard your edits before leaving.",
  "settings.unsaved.discard": "Discard",
  "settings.unsaved.save": "Save changes",
  "settings.unsaved.saving": "Saving…",
  "settings.saved": "Settings saved",
  "settings.saveFailed": "Could not save the settings",
  "settings.memoryOrderError": "Minimum memory cannot be larger than maximum memory",

  // About page.
  "about.version": "Version {version}",
  "about.description":
    "Minecraft launcher for Windows. Each instance keeps its own game folder, mods and settings.",
  "about.loading": "Loading…",
  "about.couldNotLoad": "Could not load app info",
  "about.openLogs": "Open logs folder",
  "about.openLogsFailed": "Could not open the logs folder",

  // About page — auto-update.
  "about.updates.check": "Check for updates",
  "about.updates.checking": "Checking…",
  "about.updates.notChecked": "Not checked yet",
  "about.updates.upToDate": "You're up to date",
  "about.updates.available": "Version {version} is available",
  "about.updates.downloading": "Downloading update…",
  "about.updates.ready": "Restart to finish updating",
  "about.updates.checkError":
    "Could not check for updates. Check your connection, then try again.",
  "about.updates.dialog.availableTitle": "Update available",
  "about.updates.dialog.availableDescription":
    "A new version of AtomicMC is ready to install.",
  "about.updates.dialog.whatsNew": "What's new in v{version}",
  "about.updates.dialog.updateAndRestart": "Update and restart",
  "about.updates.dialog.later": "Later",
  "about.updates.dialog.downloadingTitle": "Downloading update",
  "about.updates.dialog.downloadingDescription": "Fetching the update package.",
  "about.updates.dialog.package": "Update package",
  "about.updates.dialog.bytes": "{done} MB of {total} MB",
  "about.updates.dialog.bytesUnknown": "{done} MB downloaded",
  "about.updates.dialog.downloadHint":
    "The launcher restarts automatically when the update is ready.",
  "about.updates.dialog.readyDescription":
    "The update is downloaded and verified. Restart AtomicMC to apply it.",
  "about.updates.dialog.readyInfo":
    "Your instances, worlds and settings are kept.",
  "about.updates.dialog.restartNow": "Restart now",
  "about.updates.dialog.restartFailed": "Could not restart the launcher",

  // Crash Doctor.
  "crashDoctor.title": "Crash Doctor",
  "crashDoctor.crashed": "The game stopped unexpectedly",
  "crashDoctor.findOutWhy": "Find out why",
  "crashDoctor.checkAgain": "Check logs",
  "crashDoctor.loading": "Reading the game logs…",
  "crashDoctor.error": "Could not read the game logs.",
  "crashDoctor.none": "No known problem found",
  "crashDoctor.copyDetails": "Copy error details",
  "crashDoctor.copied": "Copied",
  "crashDoctor.copyFailed": "Could not copy error details",
  "crashDoctor.noDetails":
    "Crash Doctor found no known problem in the latest logs of “{name}”.",
  "crashDoctor.evidence": "Evidence",
  "crashDoctor.severityError": "Error",
  "crashDoctor.severityWarning": "Warning",
  "crashDoctor.applied": "Fix applied",
  "crashDoctor.fixFailed": "Could not apply the fix",
  "crashDoctor.memoryUpdated": "Maximum memory set to {mb} MB",
  "crashDoctor.modDisabled": "Disabled {file}",
  "crashDoctor.javaSet": "Now using Java {major}",
  "crashDoctor.javaMissing":
    "Java {major} was not found. Choose or install it in Java settings.",
  "crashDoctor.fix.raiseMemory": "Raise memory to {mb} MB",
  "crashDoctor.fix.useJava": "Use Java {major}",
  "crashDoctor.fix.installMod": "Install {project}",
  "crashDoctor.fix.disableMod": "Disable {file}",
  "crashDoctor.fix.openJavaSettings": "Open Java settings",

  // Skin library and offline account skins.
  "skins.title": "Skins",
  "skins.help":
    "PNG skins of 64x64 or 64x32 pixels. They show only to you, unless the account is an Ely.by account.",
  "skins.import": "Import skin",
  "skins.importing": "Importing…",
  "skins.importPickTitle": "Choose a skin PNG",
  "skins.imported": "Imported “{name}”",
  "skins.importFailed": "Could not import that skin",
  "skins.defaultName": "My skin",
  "skins.loading": "Loading skins",
  "skins.loadFailed": "Could not load your skins.",
  "skins.emptyTitle": "No skins yet",
  "skins.emptyDescription":
    "Import a PNG skin of 64x64 or 64x32 pixels to use on offline accounts.",
  "skins.model.classic": "Classic",
  "skins.model.slim": "Slim",
  "skins.previewAlt": "Front view of the skin “{name}”",
  "skins.actions": "More actions for {name}",
  "skins.actionsShort": "More actions",
  "skins.rename": "Rename",
  "skins.changeModel": "Change model to {model}",
  "skins.delete": "Delete",
  "skins.renameTitle": "Rename skin",
  "skins.renameDescription": "Choose a new name for this skin, up to 32 characters.",
  "skins.renameLabel": "Name",
  "skins.renameSave": "Save name",
  "skins.renaming": "Saving…",
  "skins.renamed": "Renamed to “{name}”",
  "skins.renameFailed": "Could not rename the skin",
  "skins.modelChanged": "“{name}” now uses the {model} model",
  "skins.modelFailed": "Could not change the skin model",
  "skins.deleteTitle": "Delete skin “{name}”?",
  "skins.deleteBody":
    "This removes the skin from your library and stops using it on any account. It cannot be undone.",
  "skins.deleting": "Deleting…",
  "skins.deleted": "Deleted “{name}”",
  "skins.deleteFailed": "Could not delete the skin",
  "skins.useFor": "Use for",
  "skins.useForLabel": "Use “{name}” for",
  "skins.notUsed": "Not used",
  "skins.assigned": "“{name}” is now used by {account}",
  "skins.unassigned": "“{name}” is no longer used by any account",
  "skins.assignFailed": "Could not change which account uses the skin",
  "skins.needOfflineAccount": "Add an offline account to use a skin in game.",

  // Time Machine: snapshots, restore, scope.
  "timeMachine.title": "Time Machine",
  "timeMachine.subtitle":
    "Snapshots of this instance, so you can undo a bad change.",
  "timeMachine.create": "Create snapshot now",
  "timeMachine.creating": "Saving…",
  "timeMachine.loading": "Loading snapshots",
  "timeMachine.loadFailed": "Could not load the snapshots for this instance.",
  "timeMachine.emptyTitle": "No snapshots yet",
  "timeMachine.emptyDescription":
    "Snapshots are saved automatically before you install, remove or toggle a mod and before you change the Minecraft version or loader. With the Plus worlds or Everything scope they are also saved after you play. You can create one yourself at any time.",
  "timeMachine.timeline": "Snapshot timeline",
  "timeMachine.timelineValue": "Snapshot {index} of {count}: {label}, {when}",
  "timeMachine.oldest": "Oldest",
  "timeMachine.newest": "Newest",
  "timeMachine.selected": "Selected snapshot",
  "timeMachine.fieldWhy": "Why it was taken",
  "timeMachine.fieldSize": "Size",
  "timeMachine.fieldWorlds": "Worlds included",
  "timeMachine.noWorlds": "No worlds",
  "timeMachine.fileCountOne": "1 file",
  "timeMachine.fileCountMany": "{count} files",
  "timeMachine.reason.manual": "You created it",
  "timeMachine.reason.beforeChange": "Saved automatically before a change",
  "timeMachine.reason.gameExit": "Saved automatically after you played",
  "timeMachine.reason.beforeRestore": "Saved automatically before a restore",
  "timeMachine.allSnapshots": "All snapshots",
  "timeMachine.today": "Today",
  "timeMachine.yesterday": "Yesterday",
  "timeMachine.restore": "Restore",
  "timeMachine.restoring": "Restoring…",
  "timeMachine.restoreDialogTitle": "Restore “{label}”?",
  "timeMachine.restoreDialogBody":
    "This puts the files in this snapshot back into the instance. A safety snapshot of the current files is made first, so you can undo the restore.",
  "timeMachine.restoreWhileRunning":
    "Close the game first. Snapshots cannot be restored while this instance is running.",
  "timeMachine.restored": "Restored “{label}”",
  "timeMachine.restoredSafety":
    "A safety snapshot of the previous files was saved first.",
  "timeMachine.restoreFailed": "Could not restore the snapshot",
  "timeMachine.delete": "Delete snapshot",
  "timeMachine.deleteLabel": "Delete snapshot “{label}”",
  "timeMachine.deleteDialogTitle": "Delete snapshot “{label}”?",
  "timeMachine.deleteDialogBody":
    "This removes the snapshot and any saved files only it uses. It cannot be undone.",
  "timeMachine.deleting": "Deleting…",
  "timeMachine.deleted": "Deleted snapshot “{label}”",
  "timeMachine.deleteFailed": "Could not delete the snapshot",
  "timeMachine.created": "Saved snapshot “{label}”",
  "timeMachine.createFailed": "Could not create the snapshot",
  "timeMachine.manualLabel": "Manual snapshot",
  "timeMachine.scopeTitle": "What Time Machine saves",
  "timeMachine.scope.default": "Launcher default",
  "timeMachine.scope.modsAndConfigs": "Mods and configs",
  "timeMachine.scope.plusWorlds": "Plus worlds",
  "timeMachine.scope.everything": "Everything",
  "timeMachine.scopeHelp.modsAndConfigs":
    "Saves mods, config and options.txt before risky changes.",
  "timeMachine.scopeHelp.plusWorlds":
    "Also saves each world that changed since its last snapshot, after you play. Keeps the last 5 snapshots of each world.",
  "timeMachine.scopeHelp.everything":
    "Also saves every world each time, including after you play.",
  "timeMachine.scopeFollowingDefault":
    "Following the launcher default ({scope}).",
  "timeMachine.scopeSaved": "Saved the Time Machine scope for this instance",
  "timeMachine.scopeFailed": "Could not save the Time Machine scope",
  "timeMachine.settingsHelp":
    "How much of this instance the Time Machine saves. Overrides the launcher default.",
  "timeMachine.using": "Using {size}",
  "timeMachine.warningTitle": "A backup snapshot could not be saved",
  "timeMachine.undoRecentChanges": "Undo recent changes in Time Machine",

  // Ely.by and authlib-injector accounts.
  "accounts.authlib.open": "Add Ely.by account",
  "accounts.authlib.title": "Add Ely.by account",
  "accounts.authlib.description":
    "Sign in with your Ely.by account to play with your Ely.by profile and skins.",
  "accounts.authlib.username": "Username or email",
  "accounts.authlib.usernamePlaceholder": "name@example.com or Minecraft name",
  "accounts.authlib.password": "Password",
  "accounts.authlib.showPassword": "Show password",
  "accounts.authlib.hidePassword": "Hide password",
  "accounts.authlib.twoFactor": "Two-factor code (optional)",
  "accounts.authlib.twoFactorHelp":
    "Two-factor accounts send the code after the password, separated by a colon (password:code). Leave this empty if two-factor sign-in is off.",
  "accounts.authlib.moreOptions": "More options",
  "accounts.authlib.apiRoot": "API root",
  "accounts.authlib.apiRootHelp":
    "Leave this empty for Ely.by. Other authlib-injector account servers use their own API root.",
  "accounts.authlib.info":
    "Your password is sent only to the account server and is never stored.",
  "accounts.authlib.relogin":
    "Signing in again to an existing account renews its session.",
  "accounts.authlib.adding": "Signing in…",
  "accounts.authlib.add": "Add account",
  "accounts.authlib.added": "Added Ely.by account “{name}”",
  "accounts.authlib.failed": "Could not sign in",

  // Cross-instance sharing.
  "sharing.title": "Sharing",
  "sharing.help":
    "Share worlds, packs, options or servers with other instances in a group.",
  "sharing.group": "Sharing group",
  "sharing.none": "None",
  "sharing.noneYet": "No sharing groups yet. Create one to share between instances.",
  "sharing.newGroup": "New group",
  "sharing.loading": "Loading sharing groups.",
  "sharing.loadFailed": "Could not load the sharing groups.",
  "sharing.sharingNow": "Sharing: {items}. Only one instance in the group can run at a time when a folder is shared.",
  "sharing.updated": "Updated sharing for {name}",
  "sharing.updateFailed": "Could not update sharing",
  "sharing.sharedBadge": "Shared",
  "sharing.dialog.title": "New sharing group",
  "sharing.dialog.description":
    "Pick the things the instances in this group share with each other.",
  "sharing.dialog.name": "Group name",
  "sharing.dialog.namePlaceholder": "For example: Modded adventure",
  "sharing.dialog.items": "Shared between instances",
  "sharing.dialog.create": "Create group",
  "sharing.dialog.creating": "Creating…",
  "sharing.dialog.created": "Created sharing group “{name}”",
  "sharing.dialog.createFailed": "Could not create the sharing group",
  "sharing.item.saves": "Saves",
  "sharing.item.savesHelp":
    "Worlds are shared, so only one of these instances can run at a time.",
  "sharing.item.resourcePacks": "Resource packs",
  "sharing.item.resourcePacksHelp":
    "Resource packs are shared, so only one of these instances can run at a time.",
  "sharing.item.shaderPacks": "Shader packs",
  "sharing.item.shaderPacksHelp":
    "Shader packs are shared, so only one of these instances can run at a time.",
  "sharing.item.options": "Options",
  "sharing.item.optionsHelp":
    "options.txt is copied between instances when the game starts and exits.",
  "sharing.item.servers": "Server list",
  "sharing.item.serversHelp":
    "servers.dat is copied between instances when the game starts and exits.",
} as const;

/** Every translatable string, exactly as the English dictionary defines it. */
export type MessageKey = keyof typeof en;

/** A full dictionary: one text for every English key. */
export type Dictionary = Record<MessageKey, string>;
