// "New sharing group" dialog: asks for a name and which things the group
// shares, then creates the group through the create_sync_group command.

import { useState, type FormEvent } from "react";
import { LoaderCircle } from "lucide-react";
import { toast } from "@/components/ui/toaster";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { useI18n, type MessageKey } from "@/i18n";
import { createSyncGroup, type SharedItem, type SyncGroup } from "@/lib/sharing";

/** The five items a group can share, in the order shown in the dialog. */
const SHARE_ITEMS: ReadonlyArray<{
  id: SharedItem;
  labelKey: MessageKey;
  helpKey: MessageKey;
}> = [
  { id: "saves", labelKey: "sharing.item.saves", helpKey: "sharing.item.savesHelp" },
  {
    id: "resourcePacks",
    labelKey: "sharing.item.resourcePacks",
    helpKey: "sharing.item.resourcePacksHelp",
  },
  {
    id: "shaderPacks",
    labelKey: "sharing.item.shaderPacks",
    helpKey: "sharing.item.shaderPacksHelp",
  },
  {
    id: "options",
    labelKey: "sharing.item.options",
    helpKey: "sharing.item.optionsHelp",
  },
  {
    id: "servers",
    labelKey: "sharing.item.servers",
    helpKey: "sharing.item.serversHelp",
  },
];

interface NewSharingGroupDialogProps {
  /** Controlled open state. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the created group so the settings can refresh their list. */
  onCreated: (group: SyncGroup) => void;
}

/** Dialog that creates a sharing group. */
export function NewSharingGroupDialog({
  open,
  onOpenChange,
  onCreated,
}: NewSharingGroupDialogProps) {
  const { t } = useI18n();
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<Set<SharedItem>>(new Set());
  const [creating, setCreating] = useState(false);

  /** Empties the form; used when the dialog closes. */
  function reset() {
    setName("");
    setSelected(new Set());
  }

  /** Adds or removes one item from the selection. */
  function toggle(id: SharedItem, checked: boolean) {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  const canCreate = name.trim() !== "" && selected.size > 0 && !creating;

  async function handleSubmit(event?: FormEvent) {
    event?.preventDefault();
    if (!canCreate) return;
    setCreating(true);
    try {
      // Keep the items in the dialog's order, not the click order.
      const items = SHARE_ITEMS.filter((item) => selected.has(item.id)).map(
        (item) => item.id,
      );
      const group = await createSyncGroup(name.trim(), items);
      toast.success(t("sharing.dialog.created", { name: group.name }));
      onCreated(group);
      onOpenChange(false);
      reset();
    } catch (err: unknown) {
      toast.error(t("sharing.dialog.createFailed"), { description: String(err) });
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (creating) return;
        onOpenChange(next);
        if (!next) reset();
      }}
    >
      <DialogContent>
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="flex flex-col gap-4"
        >
          <DialogHeader>
            <DialogTitle>{t("sharing.dialog.title")}</DialogTitle>
            <DialogDescription>{t("sharing.dialog.description")}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor="sharing-group-name">{t("sharing.dialog.name")}</Label>
            <Input
              id="sharing-group-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={50}
              placeholder={t("sharing.dialog.namePlaceholder")}
              autoFocus
            />
          </div>

          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-body font-medium text-foreground">
              {t("sharing.dialog.items")}
            </legend>
            {SHARE_ITEMS.map((item) => (
              <label
                key={item.id}
                className="flex cursor-pointer items-start gap-1 py-1"
              >
                <Checkbox
                  checked={selected.has(item.id)}
                  onCheckedChange={(checked) => toggle(item.id, checked === true)}
                  aria-describedby={`sharing-item-help-${item.id}`}
                />
                <span className="flex min-w-0 flex-col">
                  <span className="text-body text-foreground">
                    {t(item.labelKey)}
                  </span>
                  <span
                    id={`sharing-item-help-${item.id}`}
                    className="text-meta text-muted-foreground"
                  >
                    {t(item.helpKey)}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
              disabled={creating}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={!canCreate}>
              {creating ? (
                <>
                  <LoaderCircle className="animate-spin" strokeWidth={1.75} aria-hidden />
                  {t("sharing.dialog.creating")}
                </>
              ) : (
                t("sharing.dialog.create")
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
