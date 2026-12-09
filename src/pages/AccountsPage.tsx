// Accounts page: lists the stored accounts in a framed list, adds offline
// accounts, chooses the default one and removes accounts. Microsoft accounts
// are shown as a disabled "Coming soon" action because that login flow is a
// later phase.

import { useCallback, useEffect, useState } from "react";
import { CircleAlert, LoaderCircle, LogIn, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { ACCOUNT_TABLE_COLUMNS, AccountRow } from "@/components/accounts/AccountRow";
import { AddOfflineAccountSlideOver } from "@/components/accounts/AddOfflineAccountSlideOver";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  listAccounts,
  notifyAccountsChanged,
  removeAccount,
  setDefaultAccount,
  type Account,
  type AccountsView,
} from "@/lib/accounts";

/** Shows and manages the launcher's player accounts. */
export default function AccountsPage() {
  const [view, setView] = useState<AccountsView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Id of the account whose set-default request is running.
  const [busyUuid, setBusyUuid] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  // Account waiting for the remove confirmation, if any.
  const [removing, setRemoving] = useState<Account | null>(null);
  const [removeRunning, setRemoveRunning] = useState(false);

  // One place to reload; used on mount and after every change.
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setView(await listAccounts());
    } catch (err: unknown) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /** Marks an account as the default one and refreshes the page. */
  async function handleSetDefault(account: Account) {
    setBusyUuid(account.uuid);
    try {
      await setDefaultAccount(account.uuid);
      toast.success(`“${account.username}” is now the default account`);
      await load();
      // The sidebar shows the default account, so tell it to refresh.
      notifyAccountsChanged();
    } catch (err: unknown) {
      toast.error("Could not set the default account", { description: String(err) });
    } finally {
      setBusyUuid(null);
    }
  }

  /** Deletes the account after the confirmation dialog accepted. */
  async function handleRemove() {
    if (!removing) return;
    setRemoveRunning(true);
    try {
      await removeAccount(removing.uuid);
      toast.success(`Removed “${removing.username}”`);
      setRemoving(null);
      await load();
      notifyAccountsChanged();
    } catch (err: unknown) {
      toast.error("Could not remove the account", { description: String(err) });
    } finally {
      setRemoveRunning(false);
    }
  }

  const accounts = view?.accounts ?? [];
  const defaultUuid = view?.defaultUuid ?? null;
  const microsoftCount = accounts.filter((account) => account.type === "microsoft").length;
  const offlineCount = accounts.length - microsoftCount;

  return (
    <div>
      <PageHeader
        title="Accounts"
        subtitle="Manage the accounts used when launching instances."
        nowrapSubtitle
        actions={
          <>
            {/* Disabled until the Microsoft login phase is implemented. */}
            <Tooltip>
              <TooltipTrigger asChild>
                <span tabIndex={0} className="rounded-md">
                  <Button variant="secondary" disabled>
                    <LogIn />
                    Add Microsoft account
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>Coming soon</TooltipContent>
            </Tooltip>
            <Button
              variant={!loading && error === null && accounts.length === 0 ? "secondary" : "default"}
              onClick={() => setAddOpen(true)}
            >
              <Plus />
              Add offline account
            </Button>
          </>
        }
      />

      {/* The one framed list: its body swaps by state. */}
      <div className="overflow-hidden rounded-md border border-border bg-surface-container">
        <div
          className={cn(
            "grid items-center gap-2 border-b border-outline-variant bg-surface-variant px-4 py-2",
            "text-[12px] font-bold tracking-[0.5px] text-muted-foreground uppercase",
            ACCOUNT_TABLE_COLUMNS
          )}
        >
          <span>Account</span>
          <span>Type</span>
          <span>Status</span>
          <span className="pr-2 text-right">Actions</span>
        </div>

        {error !== null ? (
          <ErrorState
            message={`Could not load accounts. ${error}`}
            onRetry={() => void load()}
            className="m-4 border-0"
          />
        ) : loading ? (
          // Placeholder rows shaped like the real ones.
          <div
            aria-busy="true"
            aria-live="polite"
            className="flex flex-col divide-y divide-outline-variant"
          >
            <span className="sr-only">Loading accounts</span>
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className={cn("grid items-center gap-2 px-4 py-3", ACCOUNT_TABLE_COLUMNS)}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="skeleton size-10 animate-pulse rounded-full bg-surface-variant" />
                  <div className="flex min-w-0 flex-col gap-1.5">
                    <div className="skeleton h-3.5 w-24 max-w-full animate-pulse rounded bg-surface-variant" />
                    <div className="skeleton h-3 w-32 max-w-full animate-pulse rounded bg-surface-variant" />
                  </div>
                </div>
                <div className="skeleton h-5 w-20 animate-pulse rounded-full bg-surface-variant" />
                <div className="skeleton h-5 w-16 animate-pulse rounded-full bg-surface-variant" />
                <div className="skeleton ml-auto h-8 w-36 animate-pulse rounded-md bg-surface-variant" />
              </div>
            ))}
          </div>
        ) : accounts.length === 0 ? (
          <EmptyState
            title="No accounts yet"
            description="Add an offline account to play locally, or use a Microsoft account for online servers."
            action={{
              label: "Add offline account",
              icon: <Plus />,
              onClick: () => setAddOpen(true),
            }}
            secondaryAction={{
              label: "Add Microsoft account",
              disabled: true,
              // Disabled until Microsoft login exists; kept for the layout.
              onClick: () => undefined,
            }}
            className="m-4 border-0"
          />
        ) : (
          <div className="flex flex-col divide-y divide-outline-variant">
            {accounts.map((account) => (
              <AccountRow
                key={account.uuid}
                account={account}
                isDefault={account.uuid === defaultUuid}
                busy={busyUuid === account.uuid}
                onSetDefault={(target) => void handleSetDefault(target)}
                onRemove={setRemoving}
              />
            ))}
          </div>
        )}

        {/* Summary line, shown once there is something to count. */}
        {!loading && error === null && accounts.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-outline-variant bg-surface-variant/30 px-4 py-2 text-[12px] leading-4 text-muted-foreground">
            <span className="tabular-nums">
              {accounts.length} {accounts.length === 1 ? "account" : "accounts"} registered (
              {microsoftCount} Microsoft, {offlineCount} Offline)
            </span>
            <span>Selected account applies across all instances unless overridden</span>
          </div>
        )}
      </div>

      <AddOfflineAccountSlideOver
        open={addOpen}
        onOpenChange={setAddOpen}
        onAdded={() => {
          void load();
          notifyAccountsChanged();
        }}
      />

      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (!open && !removeRunning) setRemoving(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove account '{removing?.username}'?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the account from the launcher. Worlds and instances are not
              affected.
              {removing?.uuid === defaultUuid && (
                <span className="mt-2 flex items-center gap-1.5 text-destructive-text">
                  <CircleAlert className="size-3.5 shrink-0" aria-hidden />
                  This is the default account; none will be selected afterwards.
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus disabled={removeRunning}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={(event) => {
                // Keep the dialog open until the backend answered.
                event.preventDefault();
                void handleRemove();
              }}
              disabled={removeRunning}
            >
              {removeRunning ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  Removing…
                </>
              ) : (
                <>
                  <Trash2 />
                  Remove account
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
