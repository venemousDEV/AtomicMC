// Sharing section of the instance settings: pick a sharing group (or None)
// and create a new group. Each change saves right away, like the global
// settings' instant controls.

import { useCallback, useEffect, useRef, useState } from "react";
import { LoaderCircle, Plus } from "lucide-react";
import { toast } from "@/components/ui/toaster";

import { ErrorState } from "@/components/ErrorState";
import { NewSharingGroupDialog } from "@/components/instances/NewSharingGroupDialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
import { useI18n, type MessageKey } from "@/i18n";
import type { Instance } from "@/lib/instances";
import {
  listSyncGroups,
  setInstanceSync,
  type SharedItem,
  type SyncGroup,
} from "@/lib/sharing";

/** The value used for "None" because Radix Select reserves an empty string. */
const NO_GROUP = "none";

/** Plain names of the shared items, for the short summary under the select. */
const ITEM_LABELS: Record<SharedItem, MessageKey> = {
  saves: "sharing.item.saves",
  resourcePacks: "sharing.item.resourcePacks",
  shaderPacks: "sharing.item.shaderPacks",
  options: "sharing.item.options",
  servers: "sharing.item.servers",
};

interface InstanceSharingSettingsProps {
  /** The instance being edited. */
  instance: Instance;
  /** Called whenever this instance joins or leaves a sharing group. */
  onSharedChange?: (shared: boolean) => void;
}

/** Sharing group select and "New group" button for one instance. */
export function InstanceSharingSettings({
  instance,
  onSharedChange,
}: InstanceSharingSettingsProps) {
  const { t } = useI18n();
  const [groups, setGroups] = useState<SyncGroup[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const requestId = useRef(0);
  const showSkeleton = useDelayedLoading(loading);

  /** Loads the groups from the backend. */
  const reload = useCallback(async () => {
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const found = await listSyncGroups();
      if (request !== requestId.current) return;
      setGroups(found);
    } catch (err: unknown) {
      if (request !== requestId.current) return;
      setError(String(err));
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    return () => {
      requestId.current += 1;
    };
  }, [reload]);

  const current = groups?.find((group) => group.members.includes(instance.id));

  /** Joins the chosen group, or leaves the current one for "None". */
  async function changeGroup(value: string) {
    if (busy) return;
    const target = value === NO_GROUP ? null : value;
    setBusy(true);
    try {
      await setInstanceSync(instance.id, target);
      toast.success(t("sharing.updated", { name: instance.name }));
      onSharedChange?.(target !== null);
      await reload();
    } catch (err: unknown) {
      toast.error(t("sharing.updateFailed"), { description: String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-labelledby="instance-sharing-title"
      className="flex flex-col gap-3 border-t border-border pt-4"
    >
      <div>
        <h3
          id="instance-sharing-title"
          className="text-body font-medium text-foreground"
        >
          {t("sharing.title")}
        </h3>
        <p className="mt-0.5 text-meta text-muted-foreground">{t("sharing.help")}</p>
      </div>

      {error !== null ? (
        <ErrorState
          message={t("sharing.loadFailed")}
          details={error}
          onRetry={() => void reload()}
        />
      ) : groups === null && showSkeleton ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">{t("sharing.loading")}</span>
          <div className="skeleton h-4 w-28 rounded-sm" />
          <div className="skeleton h-10 w-full max-w-xs rounded-md" />
        </div>
      ) : groups === null ? null : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <Label htmlFor="instance-sharing-group">{t("sharing.group")}</Label>
              <Select
                value={current?.id ?? NO_GROUP}
                onValueChange={(value) => void changeGroup(value)}
                disabled={busy}
              >
                <SelectTrigger id="instance-sharing-group">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_GROUP}>{t("sharing.none")}</SelectItem>
                  {groups.map((group) => (
                    <SelectItem key={group.id} value={group.id}>
                      {group.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDialogOpen(true)}
              disabled={busy}
            >
              {busy ? (
                <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
              ) : (
                <Plus strokeWidth={1.75} aria-hidden />
              )}
              {t("sharing.newGroup")}
            </Button>
          </div>

          {groups.length === 0 ? (
            <p className="text-meta text-muted-foreground">{t("sharing.noneYet")}</p>
          ) : current !== undefined ? (
            <p className="text-meta text-muted-foreground">
              {t("sharing.sharingNow", {
                items: current.items.map((item) => t(ITEM_LABELS[item])).join(", "),
              })}
            </p>
          ) : null}
        </div>
      )}

      <NewSharingGroupDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCreated={() => void reload()}
      />
    </section>
  );
}
