// Small round avatar for the sidebar account: the first letter of the name on
// one of the four brand colors. No pixel-art skins yet (DESIGN.md).

import { UserRound } from "lucide-react";

/** Brand colors used for avatars, with a readable text color for each. */
const AVATAR_COLORS = [
  { background: "#1B365D", color: "#FFFFFF" },
  { background: "#005A9C", color: "#FFFFFF" },
  { background: "#60C1E5", color: "#1B365D" },
  { background: "#A0E0EF", color: "#1B365D" },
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
}

/** Shows the account's initial on a palette-colored circle. */
export function AccountAvatar({ username }: AccountAvatarProps) {
  if (username === null) {
    return (
      <div className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-container-high">
        <UserRound className="size-4 text-muted-foreground" aria-hidden />
      </div>
    );
  }

  const palette = colorFor(username);

  return (
    <div
      // Dynamic palette colors cannot be written as Tailwind classes.
      style={{ backgroundColor: palette.background, color: palette.color }}
      className="flex size-7 shrink-0 items-center justify-center rounded-full font-bold text-xs"
      // The name is shown next to the avatar, so screen readers can skip it.
      aria-hidden
    >
      {username.slice(0, 1).toUpperCase()}
    </div>
  );
}
