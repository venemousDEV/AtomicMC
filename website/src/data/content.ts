// Every piece of copy and every link on the site lives here, so changing the
// download file or a headline never means hunting through components.

import {
  Boxes,
  CloudOff,
  History,
  HardDrive,
  KeyRound,
  Monitor,
  Package,
  Play,
  Share2,
  ShieldCheck,
  Stethoscope,
  type LucideIcon,
} from "lucide-react";

export const site = {
  name: "AtomicMC",
  headlineLines: ["Everything you need.", "Nothing you don't."],
  headline: "Everything you need. Nothing you don't.",
  subhead:
    "AtomicMC is a local-first Minecraft: Java Edition launcher for Windows. Each world lives in its own instance, mods install in a click, and Time Machine and Crash Doctor have your back when something breaks.",
  finalCtaHeading: "Make every launch atomic.",
  finalCtaBody:
    "One small installer. Every world in its own place. Everything stays on your PC.",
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
};

export type NavItem = { label: string; href: string; spy: string };

export const nav: NavItem[] = [
  { label: "Features", href: "#features", spy: "features" },
  { label: "Time Machine", href: "#time-machine", spy: "time-machine" },
  { label: "Crash Doctor", href: "#crash-doctor", spy: "crash-doctor" },
  { label: "FAQ", href: "#faq", spy: "faq" },
];

export const spyIds = nav.map((item) => item.spy);

export const facts: { icon: LucideIcon; label: string }[] = [
  { icon: Monitor, label: "Windows 10/11" },
  { icon: Boxes, label: "Fabric & Quilt" },
  { icon: ShieldCheck, label: "SHA-1 verified downloads" },
  { icon: CloudOff, label: "No cloud account needed" },
];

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
    title: "Undo a bad move",
    description: "Roll an instance back to before the change.",
    href: "#time-machine",
    icon: History,
  },
  {
    number: "04",
    title: "Fix a crash",
    description: "Read why the game stopped and apply the fix.",
    href: "#crash-doctor",
    icon: Stethoscope,
  },
  {
    number: "05",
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
