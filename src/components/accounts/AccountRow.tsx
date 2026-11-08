// One row in the accounts list: avatar, name, kind, UUID, a "Default" badge
// and the per-account actions (set as default, remove).

import { LoaderCircle, Star, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { Account } from "@/lib/accounts";

interface AccountRowProps {
  account: Account;
  /** Whether this is the account the launcher currently uses. */
  isDefault: boolean;
  /** True while a set-default request for exactly this account runs. */
  busy: boolean;
  /** Called when the user picks "Set default". */
  onSetDefault: (account: Account) => void;
  /** Called when the user presses the remove button (confirm happens next). */
  onRemove: (account: Account) => void;
}

/** One account entry; shows the first two letters of the name as its avatar. */
export function AccountRow({ account, isDefault, busy, onSetDefault, onRemove }: AccountRowProps) {
  const kindLabel = account.type === "microsoft" ? "Microsoft account" : "Offline account";

  return (
    <li className="flex items-center gap-4 rounded-lg border bg-card p-4">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">
        {account.username.slice(0, 2).toUpperCase()}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate font-medium">{account.username}</p>
          {isDefault && (
            <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] text-primary uppercase tracking-wide">
              Default
            </span>
          )}
        </div>
        <p className="text-muted-foreground text-xs">{kindLabel}</p>
        <p
          className="truncate font-mono text-[11px] text-muted-foreground/70"
          title={account.uuid}
        >
          {account.uuid}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        {!isDefault && (
          <Button variant="outline" size="sm" onClick={() => onSetDefault(account)} disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" /> : <Star />}
            Set default
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove ${account.username}`}
          onClick={() => onRemove(account)}
          disabled={busy}
        >
          <Trash2 />
        </Button>
      </div>
    </li>
  );
}
