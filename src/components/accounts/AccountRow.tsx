// One row in the accounts framed list: avatar, name and UUID, the account
// type, the Default badge and the per-account actions (set as default,
// remove). Microsoft accounts are shown too, even though they cannot be
// added yet.

import { LoaderCircle, ShieldCheck, Star, Trash2, WifiOff } from "lucide-react";
import { cn } from "cn";

import { StatusBadge } from "@/components/StatusBadge";
import { AccountAvatar } from "@/components/shell/AccountAvatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { Account } from "@/lib/accounts";

/** The column template shared by the list header and every row. */
export const ACCOUNT_TABLE_COLUMNS =
  "grid-cols-[minmax(0,1fr)_104px_88px_216px]";

interface AccountRowProps {
  account: Account;
  /** Whether this is the account the launcher currently uses. */
  isDefault: boolean;
  /** True while a set-default request for exactly this account runs. */
  busy: boolean;
  /** Called when the user picks "Set as default". */
  onSetDefault: (account: Account) => void;
  /** Called when the user presses the remove button (confirm happens next). */
  onRemove: (account: Account) => void;
}

/** One account entry in the framed list. */
export function AccountRow({ account, isDefault, busy, onSetDefault, onRemove }: AccountRowProps) {
  const isMicrosoft = account.type === "microsoft";

  return (
    <div
      className={cn(
        "grid items-center gap-2 px-4 py-3 transition-state hover:bg-surface-variant dark:hover:bg-surface-container-high",
        ACCOUNT_TABLE_COLUMNS
      )}
    >
      {/* Avatar, name and the UUID generated from the name. */}
      <div className="flex min-w-0 items-center gap-3">
        <AccountAvatar username={account.username} className="size-10 text-sm" />
        <div className="flex min-w-0 flex-col">
          <p
            className="truncate text-[13px] font-bold leading-[18px] text-foreground"
            title={account.username}
          >
            {account.username}
          </p>
          <p
            className="truncate font-mono text-[11px] leading-4 text-muted-foreground"
            title={account.uuid}
          >
            {account.uuid}
          </p>
        </div>
      </div>

      {/* Account type: the two kinds the backend stores. */}
      <div className="flex items-center">
        <Badge variant="secondary">
          {isMicrosoft ? (
            <ShieldCheck aria-hidden strokeWidth={1.75} />
          ) : (
            <WifiOff aria-hidden strokeWidth={1.75} />
          )}
          {isMicrosoft ? "Microsoft" : "Offline"}
        </Badge>
      </div>

      {/* Default badge, using the shared active badge style. */}
      <div className="flex items-center">
        {isDefault && <StatusBadge status="active" label="Default" />}
      </div>

      {/* Row actions. The default account has nothing to change. */}
      <div className="flex items-center justify-end gap-1">
        {!isDefault && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => onSetDefault(account)}
            disabled={busy}
            aria-label={`Set ${account.username} as default`}
          >
            {busy ? <LoaderCircle className="animate-spin" /> : <Star />}
            Set as default
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="xs"
          className="text-destructive-text hover:bg-destructive hover:text-destructive-foreground"
          onClick={() => onRemove(account)}
          disabled={busy}
          aria-label={`Remove ${account.username}`}
        >
          <Trash2 />
          Remove
        </Button>
      </div>
    </div>
  );
}
