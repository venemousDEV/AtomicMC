// Full-page flow for creating an instance. The user can create a vanilla or
// mod-loaded instance from scratch, or import an existing pack/archive.

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CircleAlert, LoaderCircle, Plus } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";

import { ErrorState } from "@/components/ErrorState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton";
import { PageHeader } from "@/components/PageHeader";
import {
  ImportInstancePanel,
  type ImportInstancePanelHandle,
} from "@/components/instances/ImportInstancePanel";
import { LoaderPicker } from "@/components/instances/LoaderPicker";
import {
  NewInstanceSourceList,
  type NewInstanceSource,
} from "@/components/instances/NewInstanceSourceList";
import { VersionPicker } from "@/components/instances/VersionPicker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createInstance, listInstances, type Instance } from "@/lib/instances";
import type { Loader } from "@/lib/loaders";

/** Returns the validation message for an instance name, or null when valid. */
function validateInstanceName(name: string, instances: Instance[]): string | null {
  const trimmed = name.trim();
  if (trimmed === "") return "Enter an instance name";

  const duplicate = instances.some(
    (instance) => instance.name.trim().toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
  );
  return duplicate ? "Name is already used" : null;
}

/** Creates an instance from the new-instance page. */
export default function NewInstancePage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [source, setSource] = useState<NewInstanceSource>(() =>
    searchParams.get("source") === "import" ? "import" : "scratch",
  );
  const [instances, setInstances] = useState<Instance[] | null>(null);
  const [instancesError, setInstancesError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [selectedVersion, setSelectedVersion] = useState<string | null>(null);
  const [versionError, setVersionError] = useState<string | null>(null);
  const [loader, setLoader] = useState<Loader>("none");
  const [loaderVersion, setLoaderVersion] = useState("");
  const [loaderError, setLoaderError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);

  const importPanelRef = useRef<ImportInstancePanelHandle>(null);

  /** Loads existing names so duplicates can be checked before creation. */
  const loadInstances = useCallback(async () => {
    setInstancesError(null);
    try {
      setInstances(await listInstances());
    } catch (err: unknown) {
      setInstances(null);
      setInstancesError(String(err));
    }
  }, []);

  useEffect(() => {
    void loadInstances();
  }, [loadInstances]);

  /** Changes the source and keeps the URL in sync. */
  function handleSourceChange(nextSource: NewInstanceSource) {
    setSource(nextSource);
    const nextParams = new URLSearchParams(searchParams);
    if (nextSource === "import") nextParams.set("source", "import");
    else nextParams.delete("source");
    setSearchParams(nextParams, { replace: true });
  }

  /** Checks the name when the field loses focus. */
  function handleNameBlur() {
    if (instances === null) return;
    setNameError(validateInstanceName(name, instances));
  }

  /** Validates the form and creates the instance through the backend. */
  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating || instances === null) return;

    const nextNameError = validateInstanceName(name, instances);
    const mcVersion = selectedVersion;
    const nextVersionError = mcVersion === null ? "Choose a Minecraft version" : null;
    const nextLoaderError =
      loader !== "none" && loaderVersion === "" ? "Choose a loader version" : null;

    setNameError(nextNameError);
    setVersionError(nextVersionError);
    setLoaderError(nextLoaderError);
    if (
      nextNameError !== null ||
      nextVersionError !== null ||
      nextLoaderError !== null ||
      mcVersion === null
    ) {
      return;
    }

    setCreating(true);
    try {
      const created = await createInstance({
        name: name.trim(),
        mcVersion,
        loader,
        loaderVersion: loader === "none" ? null : loaderVersion,
      });
      toast.success(`Created instance “${created.name}”`);
      // This task intentionally returns to the Instances page after success.
      navigate("/");
    } catch (err: unknown) {
      toast.error("Could not create the instance", { description: String(err) });
    } finally {
      setCreating(false);
    }
  }

  /** Goes back to the Instances page and stops a running import first. */
  async function handleCancel() {
    if (creating) return;
    if (source === "import" && importing) {
      await importPanelRef.current?.cancel();
    }
    navigate("/");
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-background">
      <PageHeader
        title="New instance"
        backTo="/"
        onBack={() => void handleCancel()}
        backLabel="Back to instances"
        compact
        className="shrink-0 items-center border-b border-border px-6 pt-4 pb-3"
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <NewInstanceSourceList
          source={source}
          onSourceChange={handleSourceChange}
          disabled={creating || importing}
        />

        <section className="min-w-0 flex-1 overflow-y-auto p-6">
          {source === "scratch" ? (
            instancesError !== null ? (
              <ErrorState
                message={`Could not load existing instance names. ${instancesError}`}
                onRetry={() => void loadInstances()}
                className="min-h-72"
              />
            ) : instances === null ? (
              <LoadingSkeleton variant="rows" count={5} className="max-w-2xl" />
            ) : (
              <form
                id="new-instance-form"
                onSubmit={(event) => void handleCreate(event)}
                className="flex max-w-2xl flex-col gap-6"
              >
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="new-instance-name">Instance name</Label>
                  <Input
                    id="new-instance-name"
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      if (nameError !== null) setNameError(null);
                    }}
                    onBlur={handleNameBlur}
                    placeholder="My instance"
                    maxLength={100}
                    autoFocus
                    aria-invalid={nameError !== null}
                    aria-describedby={nameError !== null ? "new-instance-name-error" : undefined}
                  />
                  {nameError !== null && (
                    <p
                      id="new-instance-name-error"
                      className="mt-0.5 flex items-center gap-1.5 text-[12px] leading-4 text-destructive-text"
                    >
                      <CircleAlert className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                      {nameError}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2">
                  <Label>Minecraft version</Label>
                  <VersionPicker
                    selected={selectedVersion}
                    onSelect={(version) => {
                      setSelectedVersion(version);
                      setVersionError(null);
                      setLoaderVersion("");
                      setLoaderError(null);
                    }}
                  />
                  {versionError !== null && (
                    <p className="flex items-center gap-1.5 text-[12px] leading-4 text-destructive-text">
                      <CircleAlert className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                      {versionError}
                    </p>
                  )}
                </div>

                <LoaderPicker
                  loader={loader}
                  loaderVersion={loaderVersion}
                  mcVersion={selectedVersion ?? ""}
                  layout="inline"
                  onLoaderChange={(nextLoader) => {
                    setLoader(nextLoader);
                    setLoaderVersion("");
                    setLoaderError(null);
                  }}
                  onVersionChange={(version) => {
                    setLoaderVersion(version);
                    if (version !== "") setLoaderError(null);
                  }}
                />
                {loaderError !== null && (
                  <p className="flex items-center gap-1.5 text-[12px] leading-4 text-destructive-text">
                    <CircleAlert className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                    {loaderError}
                  </p>
                )}
              </form>
            )
          ) : (
            <ImportInstancePanel
              ref={importPanelRef}
              onImported={() => navigate("/")}
              onBusyChange={setImporting}
            />
          )}
        </section>
      </div>

      <footer className="flex min-h-14 shrink-0 items-center justify-between gap-4 border-t border-border bg-surface-variant px-6 py-2">
        <p className="hidden min-w-0 truncate text-[12px] leading-4 text-muted-foreground sm:block">
          Target location: <span className="font-mono text-link">%APPDATA%\AtomicMC\instances</span>
        </p>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleCancel()}
            disabled={creating}
          >
            Cancel
          </Button>

          {source === "scratch" ? (
            <Button
              type="submit"
              form="new-instance-form"
              disabled={creating || instances === null || instancesError !== null}
            >
              {creating ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  Creating…
                </>
              ) : (
                <>
                  <Plus />
                  Create instance
                </>
              )}
            </Button>
          ) : (
            <Button
              type="button"
              disabled={importing}
              onClick={() => void importPanelRef.current?.chooseFile()}
            >
              {importing ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  Importing…
                </>
              ) : (
                "Choose file"
              )}
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
}
