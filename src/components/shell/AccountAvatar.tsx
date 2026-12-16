// Small round avatar for the default account: the first letter of the name on
// the selected fill. No pixel-art skins yet.

import { UserRound } from "lucide-react";
import { cn } from "cn";

interface AccountAvatarProps {
  /** Account name; null shows a generic person icon. */
  username: string | null;
  /** Extra sizing classes for larger uses, such as the accounts list. */
  className?: string;
}

/** Shows the account's initial in a neutral circle. */
export function AccountAvatar({ username, className }: AccountAvatarProps) {
  if (username === null) {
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

  return (
    <div
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-secondary font-medium text-foreground",
        className,
      )}
      aria-hidden
    >
      {username.slice(0, 1).toUpperCase()}
    </div>
  );
}
