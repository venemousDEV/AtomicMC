// One row in the accounts framed list: avatar, name and account kind, the
// Default tag or Make default action, and the More actions menu (set default
// when needed, remove). Microsoft accounts are shown too, even though they
// cannot be added yet.

import { EllipsisVertical, LoaderCircle, Star, Trash2 } from "lucide-react";

import { StatusBadge } from "@/components/StatusBadge";
import { useAccountHead } from "@/components/accounts/useAccountHead";
import { AccountAvatar } from "@/components/shell/AccountAvatar";
import { Button } from "@/components/ui/button";
import { DataTableRow } from "@/components/ui/data-table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { Account } from "@/lib/accounts";

interface AccountRowProps {
  account: Account;
  /** Whether this is the account the launcher currently uses. */
  isDefault: boolean;
  /** True while a set-default request for exactly this account runs. */
  busy: boolean;
  /** Staggers the row on the first load only. */
  enterIndex?: number;
  /** Called when the user picks "Make default" or "Set as default". */
  onSetDefault: (account: Account) => void;
  /** Called when the user picks "Remove" (confirmation happens next). */
  onRemove: (account: Account) => void;
}

/** One account entry in the framed list. */
export function AccountRow({
  account,
  isDefault,
  busy,
  enterIndex,
  onSetDefault,
  onRemove,
}: AccountRowProps) {
  const headUrl = useAccountHead(account);
  const isMicrosoft = account.type === "microsoft";
  const isAuthlib = account.type === "authlib";
  const kindLabel = isMicrosoft
    ? "Microsoft account"
    : isAuthlib
      ? "Ely.by account"
      : "Offline account";

  return (
    <DataTableRow className="accounts-row" enterIndex={enterIndex}>
      {/* Avatar and the two-line identity block. */}
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <AccountAvatar
          username={account.username}
          avatarUrl={headUrl}
          className="size-10 text-sm"
        />
        <div className="flex min-w-0 flex-col">
          <div className="flex min-w-0 items-center gap-2">
            <p className="truncate text-body font-medium text-foreground">
              {account.username}
            </p>
            {isAuthlib && <StatusBadge status="active" label="Ely.by" />}
          </div>
          <p className="truncate text-meta text-muted-foreground">{kindLabel}</p>
        </div>
      </div>

      {/* Default state or the quick action that makes this account default. */}
      {isDefault ? (
        <StatusBadge status="active" label="Default" />
      ) : (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => onSetDefault(account)}
          disabled={busy}
        >
          {busy ? (
            <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
          ) : (
            <Star strokeWidth={1.75} aria-hidden />
          )}
          Make default
          <span className="sr-only"> for {account.username}</span>
        </Button>
      )}

      {/* Overflow menu: quick set-default for non-default accounts, and remove. */}
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={busy}
                aria-label={`More actions for ${account.username}`}
              >
                <EllipsisVertical strokeWidth={1.75} aria-hidden />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">More actions</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end" className="min-w-44">
          {!isDefault && (
            <>
              <DropdownMenuItem
                disabled={busy}
                onSelect={() => onSetDefault(account)}
              >
                <Star strokeWidth={1.75} aria-hidden />
                Set as default
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem
            variant="destructive"
            disabled={busy}
            onSelect={() => onRemove(account)}
          >
            <Trash2 strokeWidth={1.75} aria-hidden />
            Remove account
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </DataTableRow>
  );
}
