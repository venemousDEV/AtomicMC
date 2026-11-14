// "Create instance" dialog: instance name plus the Minecraft version picked
// with the VersionPicker. Calls the create_instance backend command.

import { useState } from "react";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";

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
import { createInstance, type Instance } from "@/lib/instances";
import { VersionPicker } from "@/components/instances/VersionPicker";
import { IconPicker } from "@/components/instances/IconPicker";
import { LoaderPicker } from "@/components/instances/LoaderPicker";
import type { Loader } from "@/lib/loaders";

interface CreateInstanceDialogProps {
  /** Controlled open state (opened by the "Create instance" button). */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called with the fresh instance once it was created. */
  onCreated: (instance: Instance) => void;
}

/** Dialog that creates a new instance for a chosen Minecraft version. */
export function CreateInstanceDialog({ open, onOpenChange, onCreated }: CreateInstanceDialogProps) {
  const [name, setName] = useState("");
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [loader, setLoader] = useState<Loader>("none");
  const [loaderVersion, setLoaderVersion] = useState("");
  // A built-in icon key ("" = default); images can be uploaded afterwards
  // in the instance settings, once the instance exists.
  const [icon, setIcon] = useState("");
  const [creating, setCreating] = useState(false);

  const canCreate =
    name.trim() !== "" &&
    selectedVersion !== null &&
    !creating &&
    // A non-vanilla loader needs one of its versions picked.
    (loader === "none" || loaderVersion !== "");

  /** Validates, calls the backend, and closes on success or keeps the form. */
  async function handleSubmit() {
    if (!canCreate) return;
    setCreating(true);
    try {
      const created = await createInstance({
        name,
        mcVersion: selectedVersion!,
        icon,
        loader,
        loaderVersion: loader === "none" ? null : loaderVersion,
      });
      toast.success(`Created instance “${created.name}”`);
      onCreated(created);
      onOpenChange(false);
      // Reset for the next time the dialog opens.
      setName("");
      setSelectedVersion(null);
      setLoader("none");
      setLoaderVersion("");
      setIcon("");
    } catch (err: unknown) {
      toast.error("Failed to create the instance", { description: String(err) });
    } finally {
      setCreating(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create instance</DialogTitle>
          <DialogDescription>
            Choose a name and a Minecraft version. Files are downloaded when
            installing, which comes in a later phase.
          </DialogDescription>
        </DialogHeader>

        {/* A form lets Enter submit and gives free input validation. */}
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmit();
          }}
          className="flex flex-col gap-4"
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor="instance-name">Name</Label>
            <Input
              id="instance-name"
              placeholder="My world"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoFocus
              maxLength={100}
              required
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Icon (optional)</Label>
            <IconPicker value={icon} onChange={setIcon} />
          </div>

          <div className="flex flex-col gap-2">
            <Label>Minecraft version</Label>
            <VersionPicker selected={selectedVersion} onSelect={setSelectedVersion} />
          </div>

          <LoaderPicker
            loader={loader}
            loaderVersion={loaderVersion}
            mcVersion={selectedVersion ?? ""}
            onLoaderChange={setLoader}
            onVersionChange={setLoaderVersion}
          />

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!canCreate}>
              {creating ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  Creating…
                </>
              ) : (
                "Create"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
