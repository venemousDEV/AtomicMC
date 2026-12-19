// "Skins" section on the Accounts page: imports PNG skins into the local
// library, shows them in a grid of cards, and lets each skin be assigned to
// one offline account (or to none). Offline accounts get the skin through a
// resource pack written at launch; Ely.by accounts use their account skin.

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { open } from "@tauri-apps/plugin-dialog";
import { LoaderCircle, Plus, Shirt } from "lucide-react";
import { toast } from "@/components/ui/toaster";

import { EmptyState } from "@/components/EmptyState";
import { ErrorState } from "@/components/ErrorState";
import { SkinCard } from "@/components/accounts/SkinCard";
import HoldButton from "@/components/reactbits/HoldButton";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { useI18n } from "@/i18n";
import type { Account } from "@/lib/accounts";
import {
  deleteSkin,
  importSkin,
  listSkinAssignments,
  listSkins,
  renameSkin,
  setAccountSkin,
  setSkinModel,
  type SkinAssignments,
  type SkinEntry,
  type SkinModel,
} from "@/lib/skins";

/** File dialog filter: only PNG files can be imported as skins. */
const PNG_FILTERS = [{ name: "PNG image", extensions: ["png"] }];

/** Fired after a skin assignment or a delete, so the account card refreshes. */
export const SKINS_CHANGED_EVENT = "atomicmc:skins-changed";

/** Tells listeners that skins or their assignments changed. */
function notifySkinsChanged(): void {
  window.dispatchEvent(new Event(SKINS_CHANGED_EVENT));
}

interface SkinsSectionProps {
  /** The offline accounts a skin can be assigned to. */
  offlineAccounts: Account[];
}

/** The Skins section shown under the accounts list. */
export function SkinsSection({ offlineAccounts }: SkinsSectionProps) {
  const { t } = useI18n();

  const [skins, setSkins] = useState<SkinEntry[] | null>(null);
  const [assignments, setAssignments] = useState<SkinAssignments>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  /** Id of the skin whose assignment or model change is being saved. */
  const [busyId, setBusyId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<SkinEntry | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SkinEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const showSkeleton = useDelayedLoading(loading);

  /**
   * Loads the library and the assignments. `initial` shows the skeleton on
   * the first load; later refreshes keep the current cards on screen.
   */
  const load = useCallback(async (initial = false) => {
    if (initial) {
      setLoading(true);
      setSkins(null);
    }
    setError(null);
    try {
      const [list, map] = await Promise.all([
        listSkins(),
        listSkinAssignments(),
      ]);
      setSkins(list);
      setAssignments(map);
    } catch (err: unknown) {
      if (initial) setError(String(err));
      else toast.error(t("skins.loadFailed"), { description: String(err) });
    } finally {
      if (initial) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load(true);
  }, [load]);

  /** Opens the native file dialog and imports the picked PNG. */
  async function handleImport() {
    if (importing) return;
    let picked: string | string[] | null;
    try {
      picked = await open({
        multiple: false,
        directory: false,
        filters: PNG_FILTERS,
        title: t("skins.importPickTitle"),
      });
    } catch (err: unknown) {
      toast.error(t("skins.importFailed"), { description: String(err) });
      return;
    }
    if (typeof picked !== "string") return;

    // The file name (without .png) becomes the initial skin name; it can be
    // renamed from the card menu afterwards.
    const base = picked.split(/[\\/]/).pop() ?? "";
    const stem = base.replace(/\.png$/i, "").trim().slice(0, 32);
    const name = stem === "" ? t("skins.defaultName") : stem;

    setImporting(true);
    try {
      const entry = await importSkin(picked, name, "classic");
      toast.success(t("skins.imported", { name: entry.name }));
      await load();
    } catch (err: unknown) {
      toast.error(t("skins.importFailed"), { description: String(err) });
    } finally {
      setImporting(false);
    }
  }

  /** Switches a skin between Classic and Slim. */
  async function handleChangeModel(skin: SkinEntry) {
    if (busyId !== null) return;
    const next: SkinModel = skin.model === "classic" ? "slim" : "classic";
    setBusyId(skin.id);
    try {
      const updated = await setSkinModel(skin.id, next);
      toast.success(
        t("skins.modelChanged", {
          name: updated.name,
          model: t(
            updated.model === "slim"
              ? "skins.model.slim"
              : "skins.model.classic",
          ),
        }),
      );
      setSkins((current) =>
        current === null
          ? current
          : current.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch (err: unknown) {
      toast.error(t("skins.modelFailed"), { description: String(err) });
    } finally {
      setBusyId(null);
    }
  }

  /**
   * Assigns a skin to one offline account, or clears it from every account
   * (`null`). A skin is used by one account at a time, so picking a new
   * account clears the same skin from the previous one first.
   */
  async function handleUseFor(skin: SkinEntry, accountUuid: string | null) {
    if (busyId !== null) return;
    setBusyId(skin.id);
    try {
      const previous = offlineAccounts
        .filter(
          (account) =>
            account.uuid !== accountUuid && assignments[account.uuid] === skin.id,
        )
        .map((account) => account.uuid);
      for (const uuid of previous) await setAccountSkin(uuid, null);

      if (accountUuid === null) {
        toast.success(t("skins.unassigned", { name: skin.name }));
      } else {
        await setAccountSkin(accountUuid, skin.id);
        const account = offlineAccounts.find((item) => item.uuid === accountUuid);
        toast.success(
          t("skins.assigned", {
            name: skin.name,
            account: account?.username ?? "",
          }),
        );
      }
      setAssignments(await listSkinAssignments());
      notifySkinsChanged();
    } catch (err: unknown) {
      toast.error(t("skins.assignFailed"), { description: String(err) });
      // Refresh so the select shows what is really stored.
      try {
        setAssignments(await listSkinAssignments());
      } catch {
        // Keep the old map; the next successful change refreshes it.
      }
    } finally {
      setBusyId(null);
    }
  }

  /** Opens the rename dialog with the skin's current name filled in. */
  function openRename(skin: SkinEntry) {
    setRenameValue(skin.name);
    setRenameTarget(skin);
  }

  /** Saves the new name from the rename dialog. */
  async function handleRename(event?: FormEvent) {
    event?.preventDefault();
    if (renameTarget === null || renaming) return;
    const name = renameValue.trim();
    if (name === "") return;
    setRenaming(true);
    try {
      const updated = await renameSkin(renameTarget.id, name);
      toast.success(t("skins.renamed", { name: updated.name }));
      setSkins((current) =>
        current === null
          ? current
          : current.map((item) => (item.id === updated.id ? updated : item)),
      );
      setRenameTarget(null);
    } catch (err: unknown) {
      toast.error(t("skins.renameFailed"), { description: String(err) });
    } finally {
      setRenaming(false);
    }
  }

  /** Deletes the skin the confirm dialog is open for. */
  async function handleDelete() {
    if (deleteTarget === null || deleting) return;
    const target = deleteTarget;
    setDeleting(true);
    try {
      await deleteSkin(target.id);
      toast.success(t("skins.deleted", { name: target.name }));
      setDeleteTarget(null);
      await load();
      notifySkinsChanged();
    } catch (err: unknown) {
      toast.error(t("skins.deleteFailed"), { description: String(err) });
    } finally {
      setDeleting(false);
    }
  }

  const list = skins ?? [];

  return (
    <section
      aria-labelledby="skins-title"
      className="mt-10 flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            id="skins-title"
            className="text-title font-medium text-foreground"
          >
            {t("skins.title")}
          </h2>
          <p className="mt-0.5 max-w-xl text-secondary text-muted-foreground">
            {t("skins.help")}
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void handleImport()}
          disabled={importing}
        >
          {importing ? (
            <LoaderCircle
              className="animate-spin"
              strokeWidth={1.75}
              aria-hidden
            />
          ) : (
            <Plus strokeWidth={1.75} aria-hidden />
          )}
          {importing ? t("skins.importing") : t("skins.import")}
        </Button>
      </div>

      {showSkeleton ? (
        <div aria-busy="true" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <span className="sr-only">{t("skins.loading")}</span>
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="skeleton h-64 rounded-xl" />
          ))}
        </div>
      ) : error !== null ? (
        <ErrorState
          message={t("skins.loadFailed")}
          details={error}
          onRetry={() => void load(true)}
        />
      ) : skins === null ? (
        <div aria-busy="true" className="min-h-32" />
      ) : list.length === 0 ? (
        <EmptyState
          icon={
            <Shirt
              className="size-8 text-muted-foreground"
              strokeWidth={1.5}
              aria-hidden
            />
          }
          title={t("skins.emptyTitle")}
          description={t("skins.emptyDescription")}
          action={{
            label: importing ? t("skins.importing") : t("skins.import"),
            onClick: () => void handleImport(),
            disabled: importing,
            icon: importing ? (
              <LoaderCircle
                className="animate-spin"
                strokeWidth={1.75}
                aria-hidden
              />
            ) : (
              <Plus strokeWidth={1.75} aria-hidden />
            ),
          }}
          className="rounded-xl border border-border bg-card"
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {list.map((skin) => (
            <SkinCard
              key={skin.id}
              skin={skin}
              accounts={offlineAccounts}
              usedBy={offlineAccounts
                .filter((account) => assignments[account.uuid] === skin.id)
                .map((account) => account.uuid)}
              busy={busyId === skin.id}
              onRename={openRename}
              onChangeModel={(target) => void handleChangeModel(target)}
              onDelete={setDeleteTarget}
              onUseFor={(target, accountUuid) =>
                void handleUseFor(target, accountUuid)
              }
            />
          ))}
        </div>
      )}

      {/* Rename dialog */}
      <Dialog
        open={renameTarget !== null}
        onOpenChange={(next) => {
          if (renaming || next) return;
          setRenameTarget(null);
        }}
      >
        <DialogContent>
          <form
            onSubmit={(event) => void handleRename(event)}
            className="flex flex-col gap-4"
          >
            <DialogHeader>
              <DialogTitle>{t("skins.renameTitle")}</DialogTitle>
              <DialogDescription>
                {t("skins.renameDescription")}
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-2">
              <Label htmlFor="skin-rename-input">{t("skins.renameLabel")}</Label>
              <Input
                id="skin-rename-input"
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                maxLength={32}
                autoFocus
                disabled={renaming}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setRenameTarget(null)}
                disabled={renaming}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={renaming || renameValue.trim() === ""}
              >
                {renaming ? (
                  <>
                    <LoaderCircle
                      className="animate-spin"
                      strokeWidth={1.75}
                      aria-hidden
                    />
                    {t("skins.renaming")}
                  </>
                ) : (
                  t("skins.renameSave")
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete confirmation */}
      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(next) => {
          if (!next && !deleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("skins.deleteTitle", { name: deleteTarget?.name ?? "" })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("skins.deleteBody")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel autoFocus disabled={deleting}>
              {t("common.cancel")}
            </AlertDialogCancel>
            <HoldButton disabled={deleting} onHold={() => void handleDelete()}>
              {deleting ? (
                <>
                  <LoaderCircle
                    className="animate-spin"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  {t("skins.deleting")}
                </>
              ) : (
                t("skins.delete")
              )}
            </HoldButton>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
