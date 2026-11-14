// Instance icons. `instance.icon` holds "" (default icon), a built-in key
// from BUILT_IN_ICONS (drawn here from a lucide icon + color), or "custom"
// (an image the user uploaded, served by the backend as a data: URL).
// The picker lives in IconPicker.tsx; the card and dialogs render through
// <InstanceIcon> so everything stays consistent.

import { useEffect, useState } from "react";
import {
  Blocks,
  Bomb,
  Bug,
  Crown,
  Egg,
  Fish,
  Flame,
  Gem,
  Ghost,
  Globe,
  Heart,
  Mountain,
  Pickaxe,
  Rocket,
  Skull,
  Sprout,
  Swords,
  TreePine,
  type LucideIcon,
} from "lucide-react";
import { cn } from "cn";

import { CUSTOM_ICON, readInstanceIcon } from "@/lib/instances";

/** One built-in icon: a storage key, a display name and how to draw it. */
export interface BuiltInIcon {
  /** Value stored in `instance.icon` for this icon. */
  key: string;
  /** Human-readable name (tooltip / picker label). */
  name: string;
  Icon: LucideIcon;
  /** Tailwind text color class for the icon glyph. */
  color: string;
}

/** The built-in set shown in the icon picker and on the cards. */
export const BUILT_IN_ICONS: ReadonlyArray<BuiltInIcon> = [
  { key: "blocks", name: "Blocks", Icon: Blocks, color: "text-emerald-500" },
  { key: "grass", name: "Grass", Icon: Sprout, color: "text-lime-600" },
  { key: "tree", name: "Tree", Icon: TreePine, color: "text-green-600" },
  { key: "pickaxe", name: "Mining", Icon: Pickaxe, color: "text-slate-400" },
  { key: "swords", name: "Combat", Icon: Swords, color: "text-red-500" },
  { key: "tnt", name: "TNT", Icon: Bomb, color: "text-orange-500" },
  { key: "gem", name: "Diamonds", Icon: Gem, color: "text-cyan-400" },
  { key: "heart", name: "Health", Icon: Heart, color: "text-rose-500" },
  { key: "creeper", name: "Creeper", Icon: Ghost, color: "text-emerald-400" },
  { key: "skeleton", name: "Skeleton", Icon: Skull, color: "text-neutral-300" },
  { key: "endermite", name: "Bugs", Icon: Bug, color: "text-purple-400" },
  { key: "flame", name: "Nether", Icon: Flame, color: "text-orange-400" },
  { key: "end", name: "The End", Icon: Globe, color: "text-violet-400" },
  { key: "mountain", name: "Mountains", Icon: Mountain, color: "text-stone-400" },
  { key: "ocean", name: "Ocean", Icon: Fish, color: "text-sky-500" },
  { key: "farm", name: "Farming", Icon: Egg, color: "text-amber-500" },
  { key: "rocket", name: "Elytra", Icon: Rocket, color: "text-indigo-400" },
  { key: "crown", name: "Hardcore", Icon: Crown, color: "text-yellow-500" },
];

/** Finds a built-in icon by its storage key (null when unknown). */
export function findBuiltInIcon(key: string): BuiltInIcon | null {
  return BUILT_IN_ICONS.find((icon) => icon.key === key) ?? null;
}

// Custom icons are fetched once per instance and kept in this cache, so
// re-rendering the grid does not re-read the file for every card.
const customIconCache = new Map<string, string>();

/** Drops a cached custom icon (called after it was changed or removed). */
export function invalidateCustomIconCache(instanceId: string): void {
  customIconCache.delete(instanceId);
}

/**
 * Loads an instance's custom icon data: URL while `enabled` is true.
 * Returns null while loading, when disabled, or when there is none.
 */
export function useCustomIconUrl(instanceId: string, enabled: boolean): string | null {
  const [url, setUrl] = useState<string | null>(() =>
    enabled ? (customIconCache.get(instanceId) ?? null) : null,
  );

  useEffect(() => {
    if (!enabled) {
      setUrl(null);
      return;
    }
    const cached = customIconCache.get(instanceId);
    if (cached !== undefined) {
      setUrl(cached);
      return;
    }
    let cancelled = false;
    readInstanceIcon(instanceId)
      .then((value) => {
        if (cancelled) return;
        if (value !== null) customIconCache.set(instanceId, value);
        setUrl(value);
      })
      .catch(() => {
        // A missing/unreadable icon simply shows the default picture.
        if (!cancelled) setUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [instanceId, enabled]);

  return url;
}

interface InstanceIconProps {
  /** The value of `instance.icon`. */
  icon: string;
  /** Instance id, used to load a custom icon (only when icon === "custom"). */
  instanceId: string;
  /** Tailwind size classes, e.g. "size-14" (icon) / "size-7" (glyph). */
  boxClassName?: string;
  glyphClassName?: string;
}

/** Renders one instance icon in the style the cards use. */
export function InstanceIcon({
  icon,
  instanceId,
  boxClassName = "size-14",
  glyphClassName = "size-7",
}: InstanceIconProps) {
  const customUrl = useCustomIconUrl(instanceId, icon === CUSTOM_ICON);

  if (icon === CUSTOM_ICON) {
    if (customUrl !== null) {
      return (
        <img
          src={customUrl}
          alt="Instance icon"
          className={cn("rounded-md bg-muted object-cover", boxClassName)}
        />
      );
    }
    // Still loading (or the file vanished): fall through to the default.
    return <DefaultIcon boxClassName={boxClassName} glyphClassName={glyphClassName} />;
  }

  const builtIn = findBuiltInIcon(icon);
  if (builtIn !== null) {
    return (
      <div
        className={cn("flex items-center justify-center rounded-md bg-muted", boxClassName)}
        title={builtIn.name}
      >
        <builtIn.Icon className={cn(glyphClassName, builtIn.color)} />
      </div>
    );
  }

  // Empty or an unknown key (e.g. free text from older instances).
  return <DefaultIcon boxClassName={boxClassName} glyphClassName={glyphClassName} />;
}

/** The grey placeholder shown when nothing better is available. */
function DefaultIcon({ boxClassName, glyphClassName }: { boxClassName: string; glyphClassName: string }) {
  return (
    <div
      className={cn(
        "flex items-center justify-center rounded-md bg-muted text-muted-foreground",
        boxClassName,
      )}
    >
      <Blocks className={glyphClassName} />
    </div>
  );
}
