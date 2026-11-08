// Accounts page: list the stored accounts, add offline accounts, choose the
// default one and remove accounts. Microsoft accounts are shown as a
// disabled "coming soon" action because that login flow is a later phase.

import { useCallback, useEffect, useState } from "react";
import { CircleAlert, LoaderCircle, LogIn, Plus, RotateCw, UserRound } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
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
import { AccountRow } from "@/components/accounts/AccountRow";
import { AddOfflineAccountDialog } from "@/components/accounts/AddOfflineAccountDialog";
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

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Accounts</h1>
        <div className="flex items-center gap-2">
          {/* Disabled until the Microsoft login phase is implemented. */}
          <Button variant="outline" disabled title="Microsoft accounts are coming in a later update">
            <LogIn />
            Add Microsoft account
            <span className="text-muted-foreground text-xs">Coming soon</span>
          </Button>
          <Button onClick={() => setAddOpen(true)}>
            <Plus />
            Add offline account
          </Button>
        </div>
      </div>

      {error && (
        <div className="mb-6 rounded-lg border border-dashed p-6 text-center">
          <p className="text-destructive text-sm">Could not load accounts: {error}</p>
          <Button variant="outline" size="sm" className="mt-2" onClick={() => void load()}>
            <RotateCw />
            Retry
          </Button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed py-24 text-muted-foreground text-sm">
          <LoaderCircle className="size-4 animate-spin" />
          Loading accounts…
        </div>
      ) : accounts.length === 0 && !error ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-24">
          <UserRound className="size-8 text-muted-foreground" />
          <p className="text-muted-foreground text-sm">No accounts yet</p>
          <Button onClick={() => setAddOpen(true)}>
            <Plus />
            Add offline account
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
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
        </ul>
      )}

      <AddOfflineAccountDialog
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
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove account?</AlertDialogTitle>
            <AlertDialogDescription>
              “{removing?.username}” will be removed from the launcher. Worlds and
              instances are not affected.
              {removing?.uuid === defaultUuid && (
                <span className="mt-2 flex items-center gap-1 text-destructive">
                  <CircleAlert className="size-3.5" />
                  This is the default account; none will be selected afterwards.
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removeRunning}>Cancel</AlertDialogCancel>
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
                "Remove"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
