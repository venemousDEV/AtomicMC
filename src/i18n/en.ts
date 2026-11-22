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

  // Sidebar footer (account + theme picker).
  "sidebar.navigation": "Main navigation",
  "sidebar.noAccount": "No account",
  "sidebar.defaultAccount": "Default account",
  "sidebar.addOneInAccounts": "Add one in Accounts",
  "sidebar.theme": "Theme",
  "sidebar.theme.system": "System",
  "sidebar.theme.light": "Light",
  "sidebar.theme.dark": "Dark",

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

  // Settings page.
  "settings.title": "Settings",
  "settings.appearance.title": "Appearance",
  "settings.appearance.description":
    "Theme is saved on this computer and applied immediately.",
  "settings.appearance.theme": "Theme",
  "settings.theme.system": "System",
  "settings.theme.dark": "Dark",
  "settings.theme.light": "Light",
  "settings.appearance.language": "Language",
  "settings.defaults.title": "Default instance settings",
  "settings.defaults.description":
    "New instances start with these values. Existing instances keep their own settings (edit them via the card menu on the Instances page).",
  "settings.defaults.minMemory": "Default minimum memory: {value} MB",
  "settings.defaults.maxMemory": "Default maximum memory: {value} MB",
  "settings.defaults.jvmArgs": "Default extra JVM arguments (space-separated)",
  "settings.defaults.save": "Save settings",
  "settings.defaults.saving": "Saving…",

  // About page.
  "about.title": "About",
  "about.appName": "App name",
  "about.appVersion": "App version",
  "about.rootDir": "Root folder",
  "about.loading": "Loading…",
  "about.couldNotLoad": "Could not load app info",

  // About page — auto-update.
  "about.updates.title": "Updates",
  "about.updates.check": "Check for updates",
  "about.updates.checking": "Checking…",
  "about.updates.upToDate": "You are on the latest version ({version}).",
  "about.updates.available": "Version {version} is available.",
  "about.updates.download": "Download and install",
  "about.updates.downloading": "Downloading update…",
  "about.updates.restarting": "Update installed — restarting…",
  "about.updates.failed": "Update check failed",
} as const;

/** Every translatable string, exactly as the English dictionary defines it. */
export type MessageKey = keyof typeof en;

/** A full dictionary: one text for every English key. */
export type Dictionary = Record<MessageKey, string>;
