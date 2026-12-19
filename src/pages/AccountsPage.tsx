// Accounts page: lists the stored accounts in a framed list, adds offline
// accounts, chooses the default one and removes accounts. Microsoft accounts
// in existing data are shown but cannot be added yet.

import { useCallback, useEffect, useRef, useState } from "react";
import { CircleAlert, Globe, LoaderCircle, Plus, Trash2 } from "lucide-react";
import { toast } from "@/components/ui/toaster";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { AccountRow } from "@/components/accounts/AccountRow";
import { AddAuthlibAccountSlideOver } from "@/components/accounts/AddAuthlibAccountSlideOver";
import { AddOfflineAccountSlideOver } from "@/components/accounts/AddOfflineAccountSlideOver";
import { readPlayerHead } from "@/components/accounts/playerHead";
import { SKINS_CHANGED_EVENT, SkinsSection } from "@/components/accounts/SkinsSection";
import HoldButton from "@/components/reactbits/HoldButton";
import ProfileCard from "@/components/reactbits/ProfileCard";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  DataTableFrame,
  DataTableRow,
} from "@/components/ui/data-table";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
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
  const [authlibOpen, setAuthlibOpen] = useState(false);
  // Account waiting for the remove confirmation, if any.
  const [removing, setRemoving] = useState<Account | null>(null);
  const [removeRunning, setRemoveRunning] = useState(false);
  // Stagger rows only on the first successful load, never after reloads.
  const loadedOnce = useRef(false);
  const [staggerRows, setStaggerRows] = useState(false);
  // Player head picture for the account card, and a counter bumped when the
  // skins change so it is drawn again.
  const [headUrl, setHeadUrl] = useState<string | null>(null);
  const [headVersion, setHeadVersion] = useState(0);

  const showSkeleton = useDelayedLoading(loading);

  // One place to reload; used on mount and after every change.
  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await listAccounts();
      setView(next);
      if (!loadedOnce.current) {
        loadedOnce.current = true;
        setStaggerRows(true);
      } else {
        setStaggerRows(false);
      }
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

  /** Deletes the account after the confirmation dialog was accepted. */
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
  const offlineAccounts = accounts.filter((account) => account.type === "offline");
  const defaultUuid = view?.defaultUuid ?? null;
  const microsoftCount = accounts.filter((account) => account.type === "microsoft").length;
  const authlibCount = accounts.filter((account) => account.type === "authlib").length;
  const offlineCount = accounts.length - microsoftCount - authlibCount;
  const kindParts = [
    microsoftCount > 0 ? `${microsoftCount} Microsoft` : null,
    authlibCount > 0 ? `${authlibCount} Ely.by` : null,
    microsoftCount > 0 || authlibCount > 0 ? `${offlineCount} offline` : null,
  ].filter((part): part is string => part !== null);
  const hasLoaded = !loading && error === null && view !== null;
  const loadingBlank = loading && !showSkeleton;

  // The account card shows the default account, or the first one when no
  // account is marked as default.
  const featured =
    accounts.find((account) => account.uuid === defaultUuid) ??
    accounts[0] ??
    null;
  const featuredUuid = featured?.uuid ?? null;
  const featuredName = featured?.username ?? "";

  // Follow skin changes made in the Skins section below the list.
  useEffect(() => {
    const bump = () => setHeadVersion((value) => value + 1);
    window.addEventListener(SKINS_CHANGED_EVENT, bump);
    return () => window.removeEventListener(SKINS_CHANGED_EVENT, bump);
  }, []);

  // Draw the player head of the card's account (its skin face, or a pixel
  // fallback face when no skin is assigned).
  useEffect(() => {
    if (featuredUuid === null) {
      setHeadUrl(null);
      return;
    }
    let cancelled = false;
    void readPlayerHead(featuredUuid, featuredName).then((url) => {
      if (!cancelled && url !== "") setHeadUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [featuredUuid, featuredName, view, headVersion]);

  /** Puts the card account's UUID on the clipboard. */
  async function handleCopyUuid(account: Account) {
    try {
      await navigator.clipboard.writeText(account.uuid);
      toast.success(`Copied the UUID of “${account.username}”`);
    } catch (err: unknown) {
      toast.error("Could not copy the UUID", { description: String(err) });
    }
  }

  return (
    <div>
      <PageHeader
        title="Accounts"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setAuthlibOpen(true)}
            >
              <Globe strokeWidth={1.75} aria-hidden />
              Add Ely.by account
            </Button>
            <Button type="button" onClick={() => setAddOpen(true)}>
              <Plus strokeWidth={1.75} aria-hidden />
              Add account
            </Button>
          </div>
        }
      />

      <DataTableFrame className="accounts-frame">
        {error !== null ? (
          <ErrorState
            message="Couldn't load your accounts. Check that the launcher can read its data folder, then try again."
            details={error}
            onRetry={() => void load()}
            className="border-0"
          />
        ) : showSkeleton ? (
          <AccountsSkeleton />
        ) : loadingBlank ? (
          <div aria-busy="true" className="min-h-40" />
        ) : accounts.length === 0 ? (
          <EmptyState
            title="No accounts yet"
            description="Add an offline account to play locally. Microsoft accounts will be available in a later update."
            action={{
              label: "Add account",
              icon: <Plus strokeWidth={1.75} aria-hidden />,
              onClick: () => setAddOpen(true),
            }}
          />
        ) : (
          <div className="flex flex-col">
            {accounts.map((account, index) => (
              <AccountRow
                key={account.uuid}
                account={account}
                isDefault={account.uuid === defaultUuid}
                busy={busyUuid === account.uuid}
                enterIndex={staggerRows ? index : undefined}
                onSetDefault={(target) => void handleSetDefault(target)}
                onRemove={setRemoving}
              />
            ))}
          </div>
        )}
      </DataTableFrame>

      {/* Summary line below the list, announced politely when accounts change. */}
      {hasLoaded && accounts.length > 0 && (
        <p
          role="status"
          aria-live="polite"
          className="mt-2 text-meta text-muted-foreground tabular-nums"
        >
          {accounts.length} {accounts.length === 1 ? "account" : "accounts"}
          {kindParts.length > 0 ? ` (${kindParts.join(", ")})` : ""}
        </p>
      )}

      {/* React Bits ProfileCard: the default account as a player card with
          its player head. */}
      {hasLoaded && featured !== null && (
        <section aria-label="Account card" className="mt-6 flex justify-center">
          <ProfileCard
            avatarUrl={headUrl ?? ""}
            miniAvatarUrl={headUrl ?? ""}
            name={featured.username}
            title={
              featured.type === "microsoft"
                ? "Microsoft account"
                : featured.type === "authlib"
                  ? "Ely.by account"
                  : "Offline account"
            }
            handle={featured.uuid}
            status={featured.uuid === defaultUuid ? "Default account" : "Account"}
            statusColor={
              featured.uuid === defaultUuid
                ? "var(--primary)"
                : "var(--muted-foreground)"
            }
            contactText="Copy UUID"
            onContactClick={() => void handleCopyUuid(featured)}
          />
        </section>
      )}

      <SkinsSection offlineAccounts={offlineAccounts} />

      <AddOfflineAccountSlideOver
        open={addOpen}
        onOpenChange={setAddOpen}
        onAdded={() => {
          void load();
          notifyAccountsChanged();
        }}
      />

      <AddAuthlibAccountSlideOver
        open={authlibOpen}
        onOpenChange={setAuthlibOpen}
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
            <AlertDialogTitle>Remove account “{removing?.username}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the account from the launcher. Worlds and instances are not
              affected.
              {removing?.uuid === defaultUuid && (
                <span className="mt-2 flex items-start gap-1.5 text-danger">
                  <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  <span>This is the default account; none will be selected afterwards.</span>
                </span>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus disabled={removeRunning}>
              Cancel
            </AlertDialogCancel>
            <HoldButton disabled={removeRunning} onHold={() => void handleRemove()}>
              {removeRunning ? (
                <>
                  <LoaderCircle
                    className="animate-spin"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  Removing…
                </>
              ) : (
                <>
                  <Trash2 strokeWidth={1.75} aria-hidden />
                  Remove account
                </>
              )}
            </HoldButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Placeholder rows shaped like the account list, shown after 100ms. */
function AccountsSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="flex flex-col">
      <span className="sr-only">Loading accounts</span>
      {Array.from({ length: 3 }).map((_, index) => (
        <DataTableRow key={index} aria-hidden>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <div className="skeleton size-10 shrink-0 rounded-full" />
            <div className="flex min-w-0 flex-col gap-2">
              <div className="skeleton h-3.5 w-32 max-w-full rounded" />
              <div className="skeleton h-2.5 w-24 max-w-full rounded" />
            </div>
          </div>
          <div className="skeleton h-10 w-32 rounded-md" />
          <div className="skeleton size-10 shrink-0 rounded-md" />
        </DataTableRow>
      ))}
    </div>
  );
}
