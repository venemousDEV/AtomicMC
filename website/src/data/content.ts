// Every piece of copy and every link on the site lives here, so changing the
// download file or a headline never means hunting through components.

import {
  CloudOff,
  Coffee,
  Feather,
  FileJson,
  Gauge,
  HardDrive,
  Images,
  KeyRound,
  Package,
  Play,
  Share2,
  ShieldCheck,
  Shirt,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";

export const site = {
  name: "AtomicMC",
  headlineLines: ["Everything you need.", "Nothing you don't."],
  headline: "Everything you need. Nothing you don't.",
  subhead:
    "A full Minecraft: Java Edition launcher that weighs just 3.7 MB and idles at around 7 MB of memory.",
  finalCtaHeading: "Make every launch atomic.",
  finalCtaBody:
    "One 3.7 MB installer. Every world in its own place. Everything stays on your PC.",
  disclaimer:
    "Not an official Minecraft product. Not approved by or associated with Mojang or Microsoft.",
};

// The launcher is closed source and has no public release page yet, so the
// built installer ships as a static file next to this site. Swap `href` when
// hosting moves somewhere else.
export const download = {
  label: "Get AtomicMC",
  href: "/downloads/AtomicMC-0.1.0-setup.exe",
  fileName: "AtomicMC-0.1.0-setup.exe",
  version: "0.1.0",
  size: "3.7 MB",
  os: "Windows 10/11 (64-bit)",
  meta: "Windows 10/11 (64-bit) · v0.1.0 · 3.7 MB",
  note: "Free · No account required",
  // SHA-256 of public/downloads/AtomicMC-0.1.0-setup.exe. Recompute with
  // Get-FileHash whenever the installer file is replaced.
  sha256: "1B5DDAA2C8A9F3BAD19877D7A6AA6E45A9440837339DB3B21675176267CFB90B",
};

export const osNote =
  "Looks like you're on a non-Windows device — AtomicMC needs Windows 10/11 for now.";

export type NavItem = { label: string; href: string; spy: string };

export const nav: NavItem[] = [
  { label: "Features", href: "#features", spy: "features" },
  { label: "Download", href: "#download", spy: "download" },
];

export const spyIds = nav.map((item) => item.spy);

export type Scenario = {
  number: string;
  title: string;
  description: string;
  href: string;
  icon: LucideIcon;
};

export const scenarios: Scenario[] = [
  {
    number: "01",
    title: "Start playing",
    description: "Pick a version, make an instance, press Play.",
    href: "#instances",
    icon: Play,
  },
  {
    number: "02",
    title: "Mod it up",
    description: "Search Modrinth and install mods with their dependencies.",
    href: "#mods",
    icon: Package,
  },
  {
    number: "03",
    title: "When it breaks",
    description: "Undo a bad change or let Crash Doctor explain the crash.",
    href: "#crash-doctor-demo",
    icon: Stethoscope,
  },
  {
    number: "04",
    title: "Share a world",
    description: "Use one save across instances without copying files.",
    href: "#sharing",
    icon: Share2,
  },
];

export type MockKey =
  | "instances"
  | "mods"
  | "time-machine"
  | "crash-doctor"
  | "sharing";

export type Feature = {
  id: string;
  step: string;
  mock: MockKey;
  eyebrow: string;
  title: string;
  body: string;
  points: string[];
};

export const features: Feature[] = [
  {
    id: "instances",
    step: "01",
    mock: "instances",
    eyebrow: "Instances",
    title: "Every world, sealed in its own atom.",
    body: "Keep modpacks, versions and settings apart. Each instance has its own game folder, memory, Java runtime and launch arguments, so a messy experiment never touches your main world.",
    points: [
      "Named groups, custom icons and notes",
      "Per-instance Java, memory, JVM arguments and pre/post-launch commands",
      "Duplicate, import and export any instance",
    ],
  },
  {
    id: "mods",
    step: "02",
    mock: "mods",
    eyebrow: "Mods & Modrinth",
    title: "Find it, install it, dependencies included.",
    body: "Browse Modrinth for mods, resource packs, shader packs and datapacks without leaving the launcher. AtomicMC matches your loader and Minecraft version, and pulls in what each mod needs.",
    points: [
      "Fabric and Quilt loaders built in",
      "Enable, disable or remove content in one click",
      "Import and export .mrpack and Prism-style modpacks",
    ],
  },
  {
    id: "time-machine",
    step: "03",
    mock: "time-machine",
    eyebrow: "Time Machine",
    title: "A save point before every risky click.",
    body: "AtomicMC quietly records snapshots before mods, versions or loaders change, and when a world closes. Changed files are stored once, so a dozen restore points cost far less than a dozen copies.",
    points: [
      "Automatic snapshots with one-minute change batching",
      "Restore an instance and its worlds to an earlier point",
      "A safety snapshot is taken before every restore",
    ],
  },
  {
    id: "crash-doctor",
    step: "04",
    mock: "crash-doctor",
    eyebrow: "Crash Doctor",
    title: "When it crashes, it tells you why.",
    body: "Crash Doctor reads the end of the latest log and a fresh crash report, finds the pattern, and explains it in plain words, with the evidence right there and a button for the fix.",
    points: [
      "Out of memory, wrong Java, missing Fabric API, mixin failures and more",
      "Evidence from the log, collapsed until you want it",
      "Fix buttons for the problem it found",
    ],
  },
  {
    id: "sharing",
    step: "05",
    mock: "sharing",
    eyebrow: "Sharing & accounts",
    title: "One save, many instances.",
    body: "Add instances to a sharing group to use the same saves, resource packs and shader packs, while each instance keeps its own mods and settings. Sign in offline or with Ely.by, and keep tokens in Windows Credential Manager.",
    points: [
      "Shared saves, resource packs and shader packs per group",
      "A launch guard stops two instances fighting over the same world",
      "Offline accounts and Ely.by, with optional two-factor codes",
    ],
  },
];

export const lightweight = {
  eyebrow: "Light by design",
  figure: "3.7 MB",
  figureLabel: "the whole launcher",
  memory: "7 MB",
  memoryLabel: "memory while idle",
  heading: "Small enough to forget it's there.",
  body: "Most launchers ship a whole browser engine with them. AtomicMC doesn't. It is built with Tauri and Rust, and uses the WebView2 runtime that already comes with Windows. It is 3.7 MB on disk and sits at around 7 MB of memory while idle, so the RAM stays with your game.",
  points: [
    {
      icon: Feather,
      title: "No bundled browser",
      body: "Uses the WebView2 that is already on Windows 10/11 instead of carrying its own engine, and stays around 7 MB of RAM while idle.",
    },
    {
      icon: FileJson,
      title: "Plain files, no database",
      body: "Config, accounts and instances live as JSON and folders you can open yourself.",
    },
    {
      icon: Gauge,
      title: "Fast where it counts",
      body: "Long lists render only visible rows, game output arrives in batches and metadata is cached.",
    },
  ],
};

export const alsoInside = [
  {
    icon: Shirt,
    title: "Skin library",
    body: "Import PNG skins, preview them flat and put one on your offline character.",
  },
  {
    icon: Images,
    title: "Worlds & screenshots",
    body: "Browse and back up worlds, and view or delete screenshots in the built-in gallery.",
  },
  {
    icon: Coffee,
    title: "Java handled",
    body: "Finds installed Java runtimes, picks a compatible one and can download the right version.",
  },
];

export const whatsNew = {
  eyebrow: "What's new",
  heading: "Version 0.1.0",
  items: [
    "Isolated instances with their own Java, memory and launch arguments",
    "Modrinth browsing with dependency installs and .mrpack import",
    "Time Machine snapshots and Crash Doctor diagnoses",
    "Sharing groups, Ely.by accounts and the skin library",
  ],
};

export const roadmap = {
  eyebrow: "Coming next",
  heading: "On the workbench.",
  note: "Planned, not shipped yet.",
  items: [
    { title: "Forge & NeoForge", body: "Support for the other two big mod loaders." },
    {
      title: "Microsoft sign-in",
      body: "Sign in with a Microsoft account instead of offline or Ely.by.",
    },
  ],
};

export const steps = [
  {
    number: "1",
    title: "Get AtomicMC",
    body: "One small Windows installer. No account, no sign-up, no store.",
  },
  {
    number: "2",
    title: "Create an instance",
    body: "Pick any Minecraft version, choose Fabric or Quilt, set your memory and Java.",
  },
  {
    number: "3",
    title: "Press Play",
    body: "AtomicMC verifies the files, starts the game and keeps your last world one click away.",
  },
];

export const trust = {
  eyebrow: "Local-first",
  heading: "Yours, down to the last byte.",
  body: "No cloud account, no database, no mystery sync. AtomicMC keeps your files where you can see them and asks for nothing back.",
  points: [
    {
      icon: HardDrive,
      title: "Plain files, on your PC",
      body: "Configs, accounts and one folder per instance live in %APPDATA%\\AtomicMC as JSON and folders.",
    },
    {
      icon: ShieldCheck,
      title: "Verified downloads",
      body: "Minecraft libraries, assets and game files are checked against their SHA-1 hashes before use.",
    },
    {
      icon: KeyRound,
      title: "Tokens kept safe",
      body: "Ely.by tokens are stored in Windows Credential Manager, never in the accounts file.",
    },
    {
      icon: CloudOff,
      title: "No cloud account needed",
      body: "Offline accounts work out of the box. Nothing is synced to a server of ours.",
    },
  ],
};

export const faqs = [
  {
    question: "Is AtomicMC free?",
    answer:
      "Yes. AtomicMC is free to use. There is no store, no premium tier and no login wall.",
  },
  {
    question: "How big is AtomicMC?",
    answer:
      "The installer is about 3.7 MB, and AtomicMC uses around 7 MB of memory while idle. It is built with Tauri and uses the WebView2 runtime that already comes with Windows, so it doesn't bundle its own browser engine.",
  },
  {
    question: "Which Minecraft versions and loaders are supported?",
    answer:
      "Any version in Mojang's catalog, including releases, snapshots and older versions. Fabric and Quilt are supported today; Forge and NeoForge are planned.",
  },
  {
    question: "Can I sign in with a Microsoft account?",
    answer:
      "Not yet. AtomicMC currently supports offline accounts and Ely.by accounts. Microsoft sign-in is planned.",
  },
  {
    question: "Does it run on macOS or Linux?",
    answer:
      "No. AtomicMC is built for Windows 10 and 11, 64-bit, for now.",
  },
  {
    question: "Where does AtomicMC keep my files?",
    answer:
      "In %APPDATA%\\AtomicMC by default: config.json, accounts.json, shared caches and one folder per instance. It is all plain files, with no database.",
  },
  {
    question: "What if a mod breaks my game?",
    answer:
      "AtomicMC takes a Time Machine snapshot before installing, removing or toggling mods, and before version or loader changes. Restore it from the instance's Time Machine. If the game already crashed, Crash Doctor explains why and offers the fix.",
  },
  {
    question: "Do I need to install Java myself?",
    answer:
      "Usually not. AtomicMC detects installed Java runtimes and picks a compatible one, and can download the right runtime when none is available.",
  },
];
