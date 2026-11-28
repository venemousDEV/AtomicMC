// Add/Edit form for one entry in an instance's Minecraft server list. The
// panel only edits the fields that servers.dat stores in the frontend model:
// the display name and the server address.

import { useEffect, useState, type FormEvent } from "react";
import { LoaderCircle, Plus, Save } from "lucide-react";

import { SlideOver } from "@/components/SlideOver";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { GameServer } from "@/lib/servers";

interface ServerFormSlideOverProps {
  /** Whether the panel is open. */
  open: boolean;
  /** Called when the panel should open or close. */
  onOpenChange: (open: boolean) => void;
  /** The server being edited, or null when adding a new one. */
  server: GameServer | null;
  /** Saves the server. It returns true when the save succeeded. */
  onSave: (server: GameServer) => Promise<boolean>;
}

/** Form panel used to add or edit one multiplayer server. */
export function ServerFormSlideOver({
  open,
  onOpenChange,
  server,
  onSave,
}: ServerFormSlideOverProps) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [addressTouched, setAddressTouched] = useState(false);
  const [saving, setSaving] = useState(false);

  const editing = server !== null;
  const nameError = nameTouched && name.trim() === "" ? "Enter a name." : null;
  const addressError = addressTouched && address.trim() === "" ? "Enter an address." : null;

  // Start each opening with either a blank form or the selected server.
  useEffect(() => {
    if (!open) return;
    setName(server?.name ?? "");
    setAddress(server?.ip ?? "");
    setNameTouched(false);
    setAddressTouched(false);
  }, [open, server]);

  /** Keeps the panel open while a save is running. */
  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen && saving) return;
    onOpenChange(nextOpen);
  }

  /** Validates the fields and saves the server through the parent. */
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    setNameTouched(true);
    setAddressTouched(true);
    if (name.trim() === "" || address.trim() === "") return;

    setSaving(true);
    try {
      const saved = await onSave({
        name: name.trim(),
        ip: address.trim(),
        // Editing keeps the icon that Minecraft already stored.
        icon: server?.icon ?? "",
      });
      if (saved) onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <SlideOver
      open={open}
      onOpenChange={handleOpenChange}
      title={editing ? "Edit server" : "Add server"}
      description={
        editing
          ? "Update the server details in this instance."
          : "Add a multiplayer server to this instance."
      }
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={() => handleOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button type="submit" form="server-form" disabled={saving}>
            {saving ? (
              <>
                <LoaderCircle className="animate-spin" />
                Saving…
              </>
            ) : editing ? (
              <>
                <Save />
                Save server
              </>
            ) : (
              <>
                <Plus />
                Add server
              </>
            )}
          </Button>
        </>
      }
    >
      <form
        id="server-form"
        onSubmit={(event) => void handleSubmit(event)}
        className="flex flex-col gap-5"
      >
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="server-name">Name</Label>
            <span className="text-[11px] leading-4 text-muted-foreground">Required</span>
          </div>
          <Input
            id="server-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => setNameTouched(true)}
            placeholder="My server"
            maxLength={32}
            autoFocus
            autoComplete="off"
            aria-required="true"
            aria-invalid={nameError !== null}
            aria-describedby="server-name-help"
          />
          <p
            id="server-name-help"
            className={nameError === null ? "text-[11px] leading-4 text-muted-foreground" : "text-[11px] leading-4 text-destructive-text"}
          >
            {nameError ?? "The name shown in Minecraft's server list."}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="server-address">Address</Label>
            <span className="text-[11px] leading-4 text-muted-foreground">Required</span>
          </div>
          <Input
            id="server-address"
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            onBlur={() => setAddressTouched(true)}
            placeholder="mc.example.com:25565"
            maxLength={128}
            className="font-mono"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-required="true"
            aria-invalid={addressError !== null}
            aria-describedby="server-address-help"
          />
          <p
            id="server-address-help"
            className={addressError === null ? "text-[11px] leading-4 text-muted-foreground" : "text-[11px] leading-4 text-destructive-text"}
          >
            {addressError ?? "A hostname or IP address with an optional port."}
          </p>
        </div>
      </form>
    </SlideOver>
  );
}
