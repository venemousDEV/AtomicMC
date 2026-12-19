// Small round avatar for an account: the account's player head when one is
// available, otherwise the first letter of the name on the selected fill
// (or a generic person icon when there is no account).

import { UserRound } from "lucide-react";
import { cn } from "cn";

interface AccountAvatarProps {
  /** Account name; null shows a generic person icon. */
  username: string | null;
  /** Player-head picture (data URL); replaces the initial when present. */
  avatarUrl?: string | null;
  /** Extra sizing classes for larger uses, such as the accounts list. */
  className?: string;
}

/** Shows the player head, the account's initial, or a person icon. */
export function AccountAvatar({ username, avatarUrl, className }: AccountAvatarProps) {
  if (username === null && !avatarUrl) {
    return (
      <div
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground",
          className,
        )}
      >
        <UserRound className="size-4" aria-hidden />
      </div>
    );
  }

  if (avatarUrl) {
    return (
      <div
        className={cn(
          "flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted",
          className,
        )}
        aria-hidden
      >
        <img
          src={avatarUrl}
          alt=""
          draggable={false}
          className="block size-full object-contain [image-rendering:pixelated]"
        />
      </div>
    );
  }

  return (
    <div
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-secondary font-medium text-foreground",
        className,
      )}
      aria-hidden
    >
      {(username ?? "").slice(0, 1).toUpperCase()}
    </div>
  );
}
