import { useState } from "react";
import { AnimatePresence, m } from "motion/react";
import {
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileText,
  LoaderCircle,
  Stethoscope,
  TriangleAlert,
} from "lucide-react";
import { useReducedMotion } from "../../hooks/useReducedMotion";
import { EASE_OUT } from "../../lib/motion";
import { useMockTimers } from "./useMockTimers";

const MEMORY_OPTIONS = [2, 4, 6, 8];
const INSTALL_MS = 550;

/** Feature mockup: a Crash Doctor diagnosis with evidence and a fix. */
export function CrashDoctorMock() {
  const reduceMotion = useReducedMotion();
  const { after } = useMockTimers();
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  const [javaOpen, setJavaOpen] = useState(false);
  const [memory, setMemory] = useState(2);
  const [fabricInstalled, setFabricInstalled] = useState(false);
  const [fabricInstalling, setFabricInstalling] = useState(false);
  const [driverOpen, setDriverOpen] = useState(false);

  const fixed = memory >= 6;
  const swap = {
    duration: reduceMotion ? 0 : 0.22,
    ease: EASE_OUT,
  };
  const collapse = reduceMotion
    ? { opacity: 0, transition: { duration: 0 } }
    : { height: 0, opacity: 0 };
  const expand = reduceMotion
    ? false
    : ({ height: 0, opacity: 0 } as const);

  const installFabric = () => {
    if (fabricInstalled || fabricInstalling) return;
    if (reduceMotion) {
      setFabricInstalled(true);
      return;
    }
    setFabricInstalling(true);
    after(() => {
      setFabricInstalling(false);
      setFabricInstalled(true);
    }, INSTALL_MS);
  };

  return (
    <div
      role="group"
      aria-label="Interactive preview: Crash Doctor diagnosis"
      className="mock-scroll flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-background p-3 sm:p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-base font-medium">
          <Stethoscope
            className="h-4 w-4 text-primary"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          Crash Doctor
        </span>
        <span className="text-meta text-muted-foreground">Skyforge · just now</span>
      </div>

      <div className="flex flex-col gap-2.5 rounded-lg border border-border bg-card p-3">
        <div className="flex items-center gap-2">
          <TriangleAlert
            className="h-4 w-4 flex-none text-warning"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span className="flex-1 text-sm font-medium">Out of memory</span>
          {fixed ? (
            <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-meta font-medium text-primary">
              <Check className="h-3 w-3" strokeWidth={2} aria-hidden="true" />
              Fixed
            </span>
          ) : (
            <span className="hidden text-meta text-muted-foreground sm:inline">
              latest.log
            </span>
          )}
        </div>
        <p className="text-meta leading-5 text-muted-foreground">
          {fixed
            ? `Memory was raised to ${memory} GB for this instance, which should be enough for this modpack.`
            : `Minecraft ran out of memory while loading mods. The game is given ${memory} GB, which is too little for this modpack.`}
        </p>

        {/* Evidence stays collapsed until it is asked for. */}
        <button
          type="button"
          onClick={() => setEvidenceOpen((open) => !open)}
          aria-expanded={evidenceOpen}
          aria-controls="crash-mock-evidence"
          className="flex w-full items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-meta text-muted-foreground hover:text-foreground"
        >
          <span className="inline-flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Evidence · latest.log
          </span>
          {evidenceOpen ? (
            <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>

        <AnimatePresence initial={false}>
          {evidenceOpen ? (
            <m.div
              key="evidence"
              id="crash-mock-evidence"
              initial={expand}
              animate={{ height: "auto", opacity: 1 }}
              exit={collapse}
              transition={swap}
              className="overflow-hidden"
            >
              <div className="rounded-md border border-border bg-background px-2.5 py-2 font-mono text-meta text-muted-foreground">
                <p className="truncate text-danger">
                  java.lang.OutOfMemoryError: Java heap space
                </p>
                <p className="truncate">
                  at net.minecraft.client.Minecraft.run(…)
                </p>
                <p className="truncate">at java.base/java.lang.Thread.run(…)</p>
              </div>
            </m.div>
          ) : null}
        </AnimatePresence>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMemory(6);
              setJavaOpen(false);
            }}
            disabled={fixed}
            className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-meta font-medium ${
              fixed
                ? "border border-border text-muted-foreground"
                : "bg-primary text-primary-foreground hover:opacity-90"
            }`}
          >
            {fixed ? (
              <Check className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            ) : null}
            {fixed ? `Memory set to ${memory} GB` : "Raise memory to 6 GB"}
          </button>
          <button
            type="button"
            onClick={() => setJavaOpen((open) => !open)}
            aria-expanded={javaOpen}
            aria-controls="crash-mock-java"
            className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-meta font-medium ${
              javaOpen ? "border-primary" : "border-input"
            }`}
          >
            Java settings
            {javaOpen ? (
              <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>

        <AnimatePresence initial={false}>
          {javaOpen ? (
            <m.div
              key="java"
              id="crash-mock-java"
              initial={expand}
              animate={{ height: "auto", opacity: 1 }}
              exit={collapse}
              transition={swap}
              className="overflow-hidden"
            >
              <div className="flex flex-col gap-2 rounded-md border border-border bg-background p-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-meta text-muted-foreground">Memory</span>
                  {MEMORY_OPTIONS.map((gb) => (
                    <button
                      key={gb}
                      type="button"
                      aria-pressed={memory === gb}
                      onClick={() => setMemory(gb)}
                      className={`rounded-md border px-2 py-0.5 text-meta tabular-nums transition-colors duration-150 ${
                        memory === gb
                          ? "border-primary bg-muted font-medium text-foreground"
                          : "border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {gb} GB
                    </button>
                  ))}
                </div>
                <p className="text-meta text-muted-foreground">
                  Saved to Skyforge only. Other instances keep their own memory.
                </p>
              </div>
            </m.div>
          ) : null}
        </AnimatePresence>
      </div>

      <ul className="flex list-none flex-col gap-2 p-0">
        <li className="overflow-hidden rounded-lg border border-border bg-card">
          <button
            type="button"
            onClick={installFabric}
            disabled={fabricInstalled || fabricInstalling}
            aria-label={
              fabricInstalled
                ? "Fabric API installed"
                : `Install Fabric API${fabricInstalling ? " (installing)" : ""}`
            }
            className="flex w-full items-center gap-2 px-3 py-2 text-left"
          >
            <span className="min-w-0 flex-1 truncate text-meta font-medium">
              Missing Fabric API
            </span>
            <span className="inline-flex items-center gap-1 text-meta text-muted-foreground">
              {fabricInstalling ? (
                <>
                  <LoaderCircle
                    className="spinner h-3.5 w-3.5"
                    aria-hidden="true"
                  />
                  Installing
                </>
              ) : fabricInstalled ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-primary"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                  Installed
                </>
              ) : (
                <>
                  Install
                  <ChevronRight
                    className="h-3.5 w-3.5"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </>
              )}
            </span>
          </button>
          <AnimatePresence initial={false}>
            {fabricInstalled ? (
              <m.p
                key="fabric-done"
                initial={expand}
                animate={{ height: "auto", opacity: 1 }}
                exit={collapse}
                transition={swap}
                className="overflow-hidden border-t border-border px-3 text-meta text-muted-foreground"
              >
                <span className="block py-2">
                  Fabric API was added to Skyforge for 1.21.4.
                </span>
              </m.p>
            ) : null}
          </AnimatePresence>
        </li>

        <li className="overflow-hidden rounded-lg border border-border bg-card">
          <button
            type="button"
            onClick={() => setDriverOpen((open) => !open)}
            aria-expanded={driverOpen}
            aria-controls="crash-mock-driver"
            className="flex w-full items-center gap-2 px-3 py-2 text-left"
          >
            <span className="min-w-0 flex-1 truncate text-meta font-medium">
              Outdated graphics driver
            </span>
            <span className="inline-flex items-center gap-1 text-meta text-muted-foreground">
              {driverOpen ? "Hide" : "View"}
              {driverOpen ? (
                <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
            </span>
          </button>
          <AnimatePresence initial={false}>
            {driverOpen ? (
              <m.p
                key="driver"
                id="crash-mock-driver"
                initial={expand}
                animate={{ height: "auto", opacity: 1 }}
                exit={collapse}
                transition={swap}
                className="overflow-hidden border-t border-border px-3 text-meta leading-5 text-muted-foreground"
              >
                <span className="block py-2">
                  Minecraft 1.21.4 needs a current GPU driver. Get the latest
                  one from NVIDIA, AMD or Intel, then restart the game.
                </span>
              </m.p>
            ) : null}
          </AnimatePresence>
        </li>
      </ul>

      <p className="mt-auto text-meta text-muted-foreground">
        Reads the last 2 MiB of latest.log and fresh crash reports.
      </p>
    </div>
  );
}
