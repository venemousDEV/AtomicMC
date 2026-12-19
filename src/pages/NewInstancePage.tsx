// Full-page flow for creating an instance. The user can create a vanilla or
// mod-loaded instance from scratch, or import an existing pack/archive.
// Fields validate when focus leaves them, submit failures collect into an
// error summary, and leaving with unsaved input asks for confirmation first.

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { CircleAlert, LoaderCircle, Plus } from "lucide-react";
import { isTauri } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  type BlockerFunction,
  useBeforeUnload,
  useBlocker,
  useNavigate,
  useSearchParams,
} from "react-router";
import { toast } from "@/components/ui/toaster";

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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDelayedLoading } from "@/hooks/useDelayedLoading";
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
  // Only a manual pick counts as a form edit; the automatic latest release is
  // just the default, so it should not trigger the unsaved-changes prompt.
  const [versionTouched, setVersionTouched] = useState(false);
  const [versionError, setVersionError] = useState<string | null>(null);
  const [loader, setLoader] = useState<Loader>("none");
  const [loaderVersion, setLoaderVersion] = useState("");
  const [loaderError, setLoaderError] = useState<string | null>(null);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);

  const importPanelRef = useRef<ImportInstancePanelHandle>(null);
  // Set when navigation is intentional (created/imported), so the route
  // blocker lets the programmatic redirect through.
  const allowLeaveRef = useRef(false);
  const allowCloseRef = useRef(false);
  const [closeRequested, setCloseRequested] = useState(false);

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

  /** Checks the loader version when its dropdown loses focus. */
  function handleLoaderVersionBlur() {
    if (loader === "none") return;
    setLoaderError(loaderVersion === "" ? "Choose a loader version" : null);
  }

  /** Moves keyboard focus to a field named in the submit error summary. */
  function focusField(id: string) {
    const element = document.getElementById(id);
    if (element === null) return;
    element.focus();
    element.scrollIntoView({ block: "center" });
  }

  /** Validates every field; returns the first field id to focus, if any. */
  function validateForm(validInstances: Instance[]): {
    nextNameError: string | null;
    nextVersionError: string | null;
    nextLoaderError: string | null;
    firstInvalidId: string | null;
  } {
    const nextNameError = validateInstanceName(name, validInstances);
    const nextVersionError =
      selectedVersion === null ? "Choose a Minecraft version" : null;
    const nextLoaderError =
      loader !== "none" && loaderVersion === "" ? "Choose a loader version" : null;

    setNameError(nextNameError);
    setVersionError(nextVersionError);
    setLoaderError(nextLoaderError);

    let firstInvalidId: string | null = null;
    if (nextNameError !== null) firstInvalidId = "new-instance-name";
    else if (nextVersionError !== null) firstInvalidId = "new-instance-version";
    else if (nextLoaderError !== null) firstInvalidId = "loader-version-select";

    return { nextNameError, nextVersionError, nextLoaderError, firstInvalidId };
  }

  /** Validates the form and creates the instance through the backend. */
  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (creating || instances === null) return;

    setSubmitAttempted(true);
    const result = validateForm(instances);
    if (
      result.nextNameError !== null ||
      result.nextVersionError !== null ||
      result.nextLoaderError !== null ||
      selectedVersion === null ||
      result.firstInvalidId !== null
    ) {
      if (result.firstInvalidId !== null) focusField(result.firstInvalidId);
      return;
    }

    setCreating(true);
    try {
      const created = await createInstance({
        name: name.trim(),
        mcVersion: selectedVersion,
        loader,
        loaderVersion: loader === "none" ? null : loaderVersion,
      });
      toast.success(`Created instance “${created.name}”`);
      // The Instances page is the destination after a successful create.
      allowLeaveRef.current = true;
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

  // Typed values are unsaved until the instance is created.
  const dirty =
    source === "scratch" &&
    !creating &&
    (name.trim() !== "" ||
      versionTouched ||
      loader !== "none" ||
      loaderVersion !== "");

  // Block route changes while the scratch form has unsaved input.
  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) =>
      !allowLeaveRef.current &&
      dirty &&
      currentLocation.pathname !== nextLocation.pathname,
    [dirty],
  );
  const blocker = useBlocker(shouldBlock);

  // Warn when the app window itself is closed with unsaved input.
  const beforeUnload = useCallback(
    (event: BeforeUnloadEvent) => {
      if (!dirty) return;
      event.preventDefault();
      event.returnValue = "";
    },
    [dirty],
  );
  useBeforeUnload(beforeUnload, { capture: true });

  // Ask before the native window closes with unsaved input.
  useEffect(() => {
    if (!dirty || !isTauri()) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;
    void getCurrentWindow()
      .onCloseRequested((event) => {
        if (allowCloseRef.current) return;
        event.preventDefault();
        setCloseRequested(true);
      })
      .then((stop) => {
        if (disposed) stop();
        else unlisten = stop;
      })
      .catch((err: unknown) => {
        console.error("Could not watch the window close event", err);
      });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [dirty]);

  useEffect(() => {
    if (!dirty) setCloseRequested(false);
  }, [dirty]);

  useEffect(() => {
    if (!dirty && blocker.state === "blocked") blocker.reset();
  }, [blocker, dirty]);

  // Summary shown after a submit attempt that left fields invalid.
  const errorItems = [
    nameError === null
      ? null
      : { id: "new-instance-name", message: nameError },
    versionError === null
      ? null
      : { id: "new-instance-version", message: versionError },
    loaderError === null
      ? null
      : { id: "loader-version-select", message: loaderError },
  ].filter((item): item is { id: string; message: string } => item !== null);

  const loadingInstances = instances === null && instancesError === null;
  const showSkeleton = useDelayedLoading(loadingInstances);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="New instance"
        backTo="/"
        onBack={() => void handleCancel()}
        backLabel="Back to instances"
        compact
        className="shrink-0 items-center border-b border-border pb-4"
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-form flex-col gap-6 py-6">
          <NewInstanceSourceList
            source={source}
            onSourceChange={handleSourceChange}
            disabled={creating || importing}
          />

          {source === "scratch" ? (
            instancesError !== null ? (
              <ErrorState
                message="Could not load existing instance names."
                details={instancesError}
                onRetry={() => void loadInstances()}
                secondaryAction={{
                  label: "Back to instances",
                  onClick: () => void handleCancel(),
                }}
                className="min-h-72"
              />
            ) : instances === null ? (
              showSkeleton ? (
                <LoadingSkeleton
                  variant="rows"
                  count={4}
                  label="Loading instance names"
                />
              ) : (
                <div aria-busy="true" className="min-h-72" />
              )
            ) : (
              <form
                id="new-instance-form"
                onSubmit={(event) => void handleCreate(event)}
                noValidate
                className="flex flex-col gap-6"
              >
                {submitAttempted && errorItems.length > 0 && (
                  <div
                    role="alert"
                    className="flex flex-col gap-2 rounded-lg border border-danger bg-card p-4"
                  >
                    <p className="flex items-center gap-2 text-body font-medium text-foreground">
                      <CircleAlert
                        className="size-4 shrink-0 text-danger"
                        strokeWidth={1.75}
                        aria-hidden
                      />
                      Check the highlighted fields
                    </p>
                    <ul className="flex flex-col gap-1">
                      {errorItems.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => focusField(item.id)}
                            className="inline-flex min-h-10 items-center rounded-sm text-left text-secondary text-danger underline-offset-2 transition-state hover:underline"
                          >
                            {item.message}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <Label htmlFor="new-instance-name" className="gap-0.5">
                    Instance name
                    <span aria-hidden className="text-danger">*</span>
                    <span className="sr-only"> (required)</span>
                  </Label>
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
                    aria-required="true"
                    aria-invalid={nameError !== null}
                    aria-describedby={
                      nameError !== null ? "new-instance-name-error" : "new-instance-name-help"
                    }
                  />
                  {nameError !== null ? (
                    <p
                      id="new-instance-name-error"
                      role="alert"
                      className="flex items-center gap-1.5 text-meta text-danger"
                    >
                      <CircleAlert
                        className="size-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden
                      />
                      {nameError}
                    </p>
                  ) : (
                    <p
                      id="new-instance-name-help"
                      className="text-meta text-muted-foreground"
                    >
                      Used as the folder name and shown on the Instances page.
                    </p>
                  )}
                </div>

                <div
                  id="new-instance-version"
                  role="group"
                  aria-labelledby="new-instance-version-label"
                  aria-describedby={
                    versionError !== null ? "new-instance-version-error" : undefined
                  }
                  tabIndex={-1}
                  className="flex flex-col gap-2 rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                  <Label id="new-instance-version-label" className="gap-0.5">
                    Minecraft version
                    <span aria-hidden className="text-danger">*</span>
                    <span className="sr-only"> (required)</span>
                  </Label>
                  <VersionPicker
                    selected={selectedVersion}
                    onAutoSelect={(version) => {
                      setSelectedVersion(version);
                      setVersionError(null);
                    }}
                    onSelect={(version) => {
                      setVersionTouched(true);
                      setSelectedVersion(version);
                      setVersionError(null);
                      setLoaderVersion("");
                      setLoaderError(null);
                    }}
                  />
                  {versionError !== null && (
                    <p
                      id="new-instance-version-error"
                      role="alert"
                      className="flex items-center gap-1.5 text-meta text-danger"
                    >
                      <CircleAlert
                        className="size-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden
                      />
                      {versionError}
                    </p>
                  )}
                </div>

                <LoaderPicker
                  loader={loader}
                  loaderVersion={loaderVersion}
                  mcVersion={selectedVersion ?? ""}
                  layout="inline"
                  versionError={loaderError ?? undefined}
                  onVersionBlur={handleLoaderVersionBlur}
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
              </form>
            )
          ) : (
            <ImportInstancePanel
              ref={importPanelRef}
              onImported={() => {
                allowLeaveRef.current = true;
                navigate("/");
              }}
              onBusyChange={setImporting}
            />
          )}
        </div>
      </div>

      <footer className="shrink-0 border-t border-border">
        <div className="mx-auto flex w-full max-w-form flex-wrap items-center justify-between gap-3 py-3">
          <p className="hidden min-w-0 truncate text-meta text-muted-foreground sm:block">
            Target location:{" "}
            <span className="font-mono">{"%APPDATA%\\AtomicMC\\instances"}</span>
          </p>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="secondary"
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
                    <LoaderCircle
                      className="animate-spin"
                      strokeWidth={1.75}
                      aria-hidden
                    />
                    Creating…
                  </>
                ) : (
                  <>
                    <Plus strokeWidth={1.75} aria-hidden />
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
                    <LoaderCircle
                      className="animate-spin"
                      strokeWidth={1.75}
                      aria-hidden
                    />
                    Importing…
                  </>
                ) : (
                  "Choose file"
                )}
              </Button>
            )}
          </div>
        </div>
      </footer>

      <AlertDialog
        open={blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open && blocker.state === "blocked") blocker.reset();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave without creating?</AlertDialogTitle>
            <AlertDialogDescription>
              The details on this page have not been used to create an instance
              yet.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={() => {
                if (blocker.state === "blocked") blocker.reset();
              }}
            >
              Keep editing
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (blocker.state === "blocked") {
                  allowLeaveRef.current = true;
                  blocker.proceed();
                }
              }}
            >
              Leave page
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={closeRequested}
        onOpenChange={(open) => {
          if (!open) setCloseRequested(false);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close without creating?</AlertDialogTitle>
            <AlertDialogDescription>
              The details on this page have not been used to create an instance
              yet.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setCloseRequested(false)}>
              Keep editing
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                allowCloseRef.current = true;
                setCloseRequested(false);
                void getCurrentWindow().close();
              }}
            >
              Close window
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
