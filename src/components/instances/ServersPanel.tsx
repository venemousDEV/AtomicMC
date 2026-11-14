// The "Servers" tab of the instance settings dialog: shows and edits the
// instance's multiplayer server list (servers.dat). Rows are name + address
// inputs; changes only reach the disk when "Save changes" is pressed.

import { useCallback, useEffect, useState } from "react";
import { FolderOpen, LoaderCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { openInstancePath, type Instance } from "@/lib/instances";
import { listServers, saveServers, type GameServer } from "@/lib/servers";

interface ServersPanelProps {
  /** The instance whose server list is edited. */
  instance: Instance;
}

/** An editable row: icon (if any), name, address and a remove button. */
function ServerRow({
  server,
  index,
  onChange,
  onRemove,
}: {
  server: GameServer;
  index: number;
  onChange: (index: number, server: GameServer) => void;
  onRemove: (index: number) => void;
}) {
  return (
    <li className="flex items-center gap-2 p-2.5">
      {server.icon !== "" && (
        <img
          src={`data:image/png;base64,${server.icon}`}
          alt=""
          className="h-8 w-8 shrink-0"
        />
      )}
      <Input
        value={server.name}
        onChange={(event) => onChange(index, { ...server, name: event.target.value })}
        placeholder="Server name"
        maxLength={32}
        aria-label={`Name of server ${index + 1}`}
        className="flex-1"
      />
      <Input
        value={server.ip}
        onChange={(event) => onChange(index, { ...server, ip: event.target.value })}
        placeholder="mc.example.com:25565"
        maxLength={128}
        aria-label={`Address of server ${index + 1}`}
        className="flex-1 font-mono"
      />
      <Button
        size="sm"
        variant="ghost"
        className="text-destructive hover:text-destructive"
        onClick={() => onRemove(index)}
        aria-label={`Remove server ${index + 1}`}
      >
        <Trash2 />
      </Button>
    </li>
  );
}

/** The servers tab: editable server rows plus add/remove/save. */
export function ServersPanel({ instance }: ServersPanelProps) {
  const [rows, setRows] = useState<GameServer[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloading, setReloading] = useState(false);
  const [saving, setSaving] = useState(false);
  /** True while the local rows differ from the file on disk. */
  const [dirty, setDirty] = useState(false);

  /** Loads the server list from servers.dat (discards local edits). */
  const refresh = useCallback(async () => {
    setReloading(true);
    try {
      setRows(await listServers(instance.id));
      setDirty(false);
      setError(null);
    } catch (err: unknown) {
      setError(String(err));
    } finally {
      setReloading(false);
    }
  }, [instance.id]);

  // Load once when the tab is shown.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  /** Applies a row edit and marks the list as changed. */
  function updateRow(index: number, server: GameServer) {
    setRows((current) =>
      current === null
        ? current
        : current.map((row, i) => (i === index ? server : row)),
    );
    setDirty(true);
  }

  /** Removes a row and marks the list as changed. */
  function removeRow(index: number) {
    setRows((current) =>
      current === null ? current : current.filter((_, i) => i !== index),
    );
    setDirty(true);
  }

  /** Adds an empty row at the end. */
  function addRow() {
    setRows((current) =>
      current === null
        ? current
        : [...current, { name: "", ip: "", icon: "" }],
    );
    setDirty(true);
  }

  /** Writes the edited list back to servers.dat. */
  async function handleSave() {
    if (rows === null || saving) return;
    if (rows.some((row) => row.name.trim() === "" || row.ip.trim() === "")) {
      toast.error("Every server needs a name and an address");
      return;
    }
    setSaving(true);
    try {
      await saveServers(instance.id, rows);
      toast.success("Saved the server list");
      setDirty(false);
    } catch (err: unknown) {
      toast.error("Could not save the server list", { description: String(err) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-muted-foreground text-xs">
          Stored in the instance&apos;s <code>servers.dat</code>.
        </p>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={() => void openInstancePath(instance.id, "minecraft")}
            aria-label="Open the game folder"
          >
            <FolderOpen />
            Open folder
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void refresh()}
            disabled={reloading}
            aria-label="Reload the server list"
          >
            {reloading ? <LoaderCircle className="animate-spin" /> : <RefreshCw />}
            Reload
          </Button>
        </div>
      </div>

      {error !== null && (
        <div className="flex flex-col items-start gap-2 rounded-md border border-destructive/40 p-3">
          <p className="text-destructive text-sm">Loading the servers failed: {error}</p>
          <Button size="sm" variant="outline" onClick={() => void refresh()}>
            Retry
          </Button>
        </div>
      )}

      {rows !== null && error === null && rows.length === 0 && (
        <p className="text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm">
          No servers yet. Use “Add server” to add one.
        </p>
      )}

      {rows !== null && rows.length > 0 && (
        <ul className="flex max-h-72 flex-col divide-y overflow-y-auto rounded-md border">
          {rows.map((row, index) => (
            <ServerRow
              key={index}
              server={row}
              index={index}
              onChange={updateRow}
              onRemove={removeRow}
            />
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={addRow} disabled={rows === null}>
          <Plus />
          Add server
        </Button>
        <Button size="sm" onClick={() => void handleSave()} disabled={rows === null || !dirty || saving}>
          {saving ? (
            <>
              <LoaderCircle className="animate-spin" />
              Saving…
            </>
          ) : (
            "Save changes"
          )}
        </Button>
      </div>
    </div>
  );
}
