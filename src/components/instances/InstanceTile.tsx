// The 40/48/56px tinted instance tile used on cards, the Continue strip and
// the instance header. The tint comes from the instance id; the glyph is the
// user's chosen icon, their uploaded image, or the first letter of the name.

import type { CSSProperties } from "react";
import { Blocks } from "lucide-react";
import { cn } from "cn";

import {
  findBuiltInIcon,
  useCustomIconUrl,
} from "@/components/instances/InstanceIcon";
import { instanceTint } from "@/components/instances/instanceTint";
import { CUSTOM_ICON, type Instance } from "@/lib/instances";

type TileInstance = Pick<Instance, "id" | "icon" | "name">;

interface InstanceTileProps {
  instance: TileInstance;
  /** Visual tile size: 40, 48 or 56px (default 40). */
  size?: 40 | 48 | 56;
  /** Shows the pulsing running dot in the top-right corner. */
  running?: boolean;
  className?: string;
  style?: CSSProperties;
}

/** Tinted icon tile that carries the instance's identity and tint color. */
export function InstanceTile({
  instance,
  size = 40,
  running = false,
  className,
  style,
}: InstanceTileProps) {
  const tint = instanceTint(instance.id);
  const customUrl = useCustomIconUrl(instance.id, instance.icon === CUSTOM_ICON);
  const builtIn = findBuiltInIcon(instance.icon);
  const initial = instance.name.trim().charAt(0).toUpperCase();

  const boxClass =
    size === 56 ? "size-14" : size === 48 ? "size-12" : "size-10";
  const glyphClass =
    size === 56 ? "size-7" : size === 48 ? "size-6" : "size-5";
  const letterClass = size === 56 ? "text-page-title" : "text-title";

  return (
    <span
      data-tint={tint}
      data-vt-tile=""
      style={style}
      className={cn(
        "instance-tile relative inline-flex shrink-0 items-center justify-center rounded-md",
        boxClass,
        className,
      )}
    >
      {customUrl !== null ? (
        <img
          src={customUrl}
          alt=""
          className="size-full rounded-md object-cover"
        />
      ) : builtIn !== null ? (
        <builtIn.Icon
          className={cn(glyphClass, "text-tint-ink")}
          strokeWidth={1.75}
          aria-hidden
        />
      ) : initial !== "" ? (
        <span
          aria-hidden
          className={cn("font-medium leading-none text-tint-ink", letterClass)}
        >
          {initial}
        </span>
      ) : (
        <Blocks
          className={cn(glyphClass, "text-tint-ink")}
          strokeWidth={1.75}
          aria-hidden
        />
      )}
      {running && (
        <span
          aria-hidden
          className="status-dot-live absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary"
        />
      )}
    </span>
  );
}
