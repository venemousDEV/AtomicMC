// Continue-playing strip shown above the instance toolbar. It picks the most
// recently played instance and shows its tint, live state and main action.

import { useEffect, useRef, useState } from "react";
import { Download, LoaderCircle, Play, Square } from "lucide-react";

import { StatusBadge } from "@/components/StatusBadge";
import ClickSpark from "@/components/reactbits/ClickSpark";
import SpotlightCard from "@/components/reactbits/SpotlightCard";
import SpecularButton from "@/components/reactbits/SpecularButton";
import type { InstanceInlineProgress } from "@/components/instances/InstanceCard";
import { InstanceTile } from "@/components/instances/InstanceTile";
import {
  formatLastPlayed,
  formatLoaderName,
  formatPlayTime,
} from "@/components/instances/instanceFormat";
import { instanceTint } from "@/components/instances/instanceTint";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { Instance } from "@/lib/instances";

// SpecularButton accepts the tint as `var(--token)`; its WebGL probe reads
// the computed value.
const PLAY_BUTTON_TINT = {
  tint: "var(--primary)",
  textColor: "var(--primary-foreground)",
  lineColor: "var(--foreground)",
  baseColor: "var(--primary)",
} as const;

interface ContinueHeroBannerProps {
  instance: Instance;
  installed: boolean;
  running: boolean;
  launching: boolean;
  installProgress: InstanceInlineProgress | null;
  cancelling?: boolean;
  onOpen: (instance: Instance, source?: HTMLElement | null) => void;
  onPlay: (instance: Instance) => void;
  onInstall: (instance: Instance) => void;
  onCancelInstall?: () => void;
  onKill: (instance: Instance) => void;
}

/** When each instance was first seen running, so the elapsed label survives
 *  the strip remounting or switching to another instance after a restart. */
const runningSince = new Map<string, number>();

/** Formats elapsed seconds as m:ss or h:mm:ss for the live running label. */
function formatElapsed(totalSeconds: number): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (value: number) => String(value).padStart(2, "0");
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  return `${minutes}:${pad(seconds)}`;
}

/** Continue-playing strip highlighting the most recent instance. */
export function ContinueHeroBanner({
  instance,
  installed,
  running,
  launching,
  installProgress,
  cancelling = false,
  onOpen,
  onPlay,
  onInstall,
  onCancelInstall,
  onKill,
}: ContinueHeroBannerProps) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const [runningSeconds, setRunningSeconds] = useState(0);

  // Count up from the moment the game was first seen running; the start time
  // is remembered per instance while it runs.
  useEffect(() => {
    if (!running) {
      runningSince.delete(instance.id);
      setRunningSeconds(0);
      return;
    }
    const startedAt = runningSince.get(instance.id) ?? Date.now();
    runningSince.set(instance.id, startedAt);
    const update = () => {
      setRunningSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [running, instance.id]);

  const loaderLabel = formatLoaderName(instance.loader);
  const lastPlayedLabel =
    instance.lastPlayed !== null
      ? formatLastPlayed(instance.lastPlayed)
      : "Ready to play";
  const playTimeLabel =
    instance.playTime > 0 ? formatPlayTime(instance.playTime) : "";
  const subtitle = running
    ? `Running for ${formatElapsed(runningSeconds)}`
    : launching
      ? "Starting Minecraft..."
      : installProgress !== null
        ? `${installProgress.stageLabel}, ${installProgress.percent}%`
        : `${loaderLabel} on Minecraft ${instance.mcVersion} · ${lastPlayedLabel}${
            playTimeLabel ? `, ${playTimeLabel}` : ""
          }`;

  function handleOpen() {
    onOpen(instance, sectionRef.current);
  }

  return (
    <div ref={sectionRef} className="min-w-0">
      {/* React Bits SpotlightCard: a token spotlight follows the pointer over
          the strip surface, no shadow or glare. */}
      <SpotlightCard
        {...{ "data-tint": instanceTint(instance.id) }}
        aria-label={`Continue ${instance.name}`}
        spotlightColor="var(--primary)"
        intensity={0.1}
        spotlightSize={280}
        softness={0.85}
        shape="circle"
        borderGlow={0.5}
        proximity={60}
        smoothing={0.3}
        ambient={false}
        flare={false}
        grain={0}
        theme="dark"
        className="continue-strip flex flex-wrap items-center gap-4 rounded-lg border border-border p-4"
      >
      <button
        type="button"
        onClick={handleOpen}
        aria-label={`Open ${instance.name}`}
        className="shrink-0 rounded-md"
      >
        <InstanceTile instance={instance} size={56} running={running} />
      </button>

      <div className="flex min-w-48 flex-1 flex-col">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <button
            type="button"
            data-vt-name=""
            onClick={handleOpen}
            className="min-w-0 truncate text-left text-title font-medium text-foreground transition-state hover:text-primary"
          >
            {instance.name}
          </button>
          {running && <StatusBadge status="running" className="shrink-0" />}
        </div>
        <p className="mt-1 truncate text-secondary text-muted-foreground">
          {subtitle}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {running ? (
          <Button
            type="button"
            size="lg"
            variant="destructive"
            onClick={() => onKill(instance)}
          >
            <Square strokeWidth={1.75} />
            Stop game
          </Button>
        ) : launching ? (
          <Button type="button" size="lg" disabled>
            <LoaderCircle className="animate-spin" strokeWidth={1.75} />
            Starting...
          </Button>
        ) : installProgress !== null ? (
          <Button
            type="button"
            size="lg"
            variant="secondary"
            onClick={onCancelInstall}
            disabled={cancelling || onCancelInstall === undefined}
          >
            {cancelling ? (
              <>
                <LoaderCircle className="animate-spin" strokeWidth={1.75} />
                Cancelling...
              </>
            ) : (
              "Cancel"
            )}
          </Button>
        ) : !installed ? (
          <Button
            type="button"
            size="lg"
            onClick={() => onInstall(instance)}
          >
            <Download strokeWidth={1.75} />
            Install
          </Button>
        ) : (
          // React Bits ClickSpark: a short accent burst from the Play press,
          // marking the one primary action of the strip.
          <ClickSpark
            sparkColor="var(--primary)"
            sparkSize={10}
            sparkRadius={24}
            sparkCount={8}
            sparkWidth={2}
            duration={300}
            easing="ease-out"
          >
            {/* React Bits SpecularButton: the strip's primary Play action. */}
            <SpecularButton
              size="lg"
              radius={8}
              onClick={() => onPlay(instance)}
              {...PLAY_BUTTON_TINT}
            >
              <Play strokeWidth={1.75} />
              Play
            </SpecularButton>
          </ClickSpark>
        )}
      </div>

      <div
        className="collapse-grid w-full"
        data-collapsed={installProgress === null ? "true" : "false"}
        aria-hidden={installProgress === null}
      >
        <div className="collapse-inner">
          <div className="pt-1">
            <div className="mb-1.5 flex items-center justify-between gap-2 text-meta">
              <span className="truncate text-muted-foreground">
                {installProgress?.stageLabel ?? ""}
              </span>
              <span className="shrink-0 text-muted-foreground tabular-nums">
                {installProgress?.percent ?? 0}%
              </span>
            </div>
            <Progress
              value={installProgress?.percent ?? 0}
              aria-label={`${instance.name} progress`}
            />
          </div>
        </div>
      </div>
      </SpotlightCard>
    </div>
  );
}
