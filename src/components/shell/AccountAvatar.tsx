// Small round avatar for the sidebar account: the first letter of the name on
// one of the four brand colors. No pixel-art skins yet (DESIGN.md).

import { UserRound } from "lucide-react";
import { cn } from "cn";

/** Brand palette tokens used for avatars, with a readable text color for each. */
const AVATAR_COLORS = [
  { background: "var(--avatar-navy)", color: "var(--avatar-text-light)" },
  { background: "var(--avatar-blue)", color: "var(--avatar-text-light)" },
  { background: "var(--avatar-cyan)", color: "var(--avatar-text-dark)" },
  { background: "var(--avatar-ice)", color: "var(--avatar-text-dark)" },
] as const;

/** Picks the same palette color for the same name every time. */
function colorFor(username: string) {
  let total = 0;
  for (const character of username) total += character.codePointAt(0) ?? 0;
  return AVATAR_COLORS[total % AVATAR_COLORS.length];
}

interface AccountAvatarProps {
  /** Account name; null shows a generic person icon. */
  username: string | null;
  /** Extra sizing classes for larger uses, such as the accounts list. */
  className?: string;
}

/** Shows the account's initial on a palette-colored circle. */
export function AccountAvatar({ username, className }: AccountAvatarProps) {
  if (username === null) {
    return (
      <div
        className={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-container-high",
          className
        )}
      >
        <UserRound className="size-4 text-muted-foreground" aria-hidden />
      </div>
    );
  }

  const palette = colorFor(username);

  return (
    <div
      // The palette entry is picked at runtime, so it reads CSS variables.
      style={{ backgroundColor: palette.background, color: palette.color }}
      className={cn(
        "flex size-7 shrink-0 items-center justify-center rounded-full font-bold text-xs",
        className
      )}
      // The name is shown next to the avatar, so screen readers can skip it.
      aria-hidden
    >
      {username.slice(0, 1).toUpperCase()}
    </div>
  );
}
