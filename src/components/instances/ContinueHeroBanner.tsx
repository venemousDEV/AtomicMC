// Continue hero banner displayed above the grid view. Highlights the most
// recently played instance (or the first instance with "Ready to play" when none
// was played), using its newest screenshot under a ~76% navy overlay (with AA-safe
// text over bright screenshots) or the single permitted brand-gradient fallback.

import { Download, LoaderCircle, Play, ScrollText, Square } from "lucide-react";
import { cn } from "cn";

import { StatusBadge } from "@/components/StatusBadge";
import type { InstanceInlineProgress } from "@/components/instances/InstanceCard";
import { InstanceIcon } from "@/components/instances/InstanceIcon";
import { formatLastPlayed, formatLoaderName } from "@/components/instances/instanceFormat";
import { useInstanceCover } from "@/components/instances/useInstanceCover";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import type { Instance } from "@/lib/instances";

interface ContinueHeroBannerProps {
  instance: Instance;
  installed: boolean;
  running: boolean;
  launching: boolean;
  hasLog: boolean;
  installProgress: InstanceInlineProgress | null;
  onOpen: (instance: Instance) => void;
  onPlay: (instance: Instance) => void;
  onInstall: (instance: Instance) => void;
  onKill: (instance: Instance) => void;
  onShowLog: (instance: Instance) => void;
}

/** Featured hero card above the instance grid. */
export function ContinueHeroBanner({
  instance,
  installed,
  running,
  launching,
  hasLog,
  installProgress,
  onOpen,
  onPlay,
  onInstall,
  onKill,
  onShowLog,
}: ContinueHeroBannerProps) {
  const { containerRef, coverUrl, loaded, onImageLoad } = useInstanceCover(instance.id, 720);
  const hasCover = coverUrl !== null;
  const loaderLabel = formatLoaderName(instance.loader);
  const lastPlayedLabel =
    instance.lastPlayed !== null ? formatLastPlayed(instance.lastPlayed) : "Ready to play";

  return (
    <section
      ref={containerRef}
      aria-label={`Continue ${instance.name}`}
      className={cn(
        "relative overflow-hidden rounded-md border border-border p-6 text-sidebar-foreground transition-state",
        hasCover ? "bg-cover-fallback" : "bg-brand-gradient",
      )}
    >
      {hasCover && (
        <>
          <img
            src={coverUrl}
            alt=""
            loading="lazy"
            decoding="async"
            onLoad={onImageLoad}
            className={cn(
              "pointer-events-none absolute inset-0 size-full object-cover transition-opacity duration-[var(--motion-surface-enter-duration)] ease-[var(--motion-surface-enter-ease)]",
              loaded ? "opacity-100" : "opacity-0",
            )}
          />
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-cover-overlay" />
        </>
      )}

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-4">
          {!hasCover && (
            <button
              type="button"
              onClick={() => onOpen(instance)}
              aria-label={`Open ${instance.name}`}
              title={`Open ${instance.name}`}
              className="shrink-0 rounded-md transition-state hover:scale-[1.03] active:scale-[0.96]"
            >
              <InstanceIcon
                icon={instance.icon}
                instanceId={instance.id}
                boxClassName="size-14 bg-white/10"
                glyphClassName="size-7"
              />
            </button>
          )}

          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-bold leading-4 tracking-[0.5px] text-sidebar-foreground/95 uppercase">
              Continue
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              {hasCover && (
                <button
                  type="button"
                  onClick={() => onOpen(instance)}
                  aria-label={`Open ${instance.name}`}
                  title={`Open ${instance.name}`}
                  className="-m-1 flex size-8 shrink-0 items-center justify-center rounded-sm transition-state hover:scale-[1.06] active:scale-[0.95]"
                >
                  <InstanceIcon
                    icon={instance.icon}
                    instanceId={instance.id}
                    boxClassName="size-6 rounded-sm bg-cover-fallback/80"
                    glyphClassName="size-3.5"
                  />
                </button>
              )}
              <button
                type="button"
                onClick={() => onOpen(instance)}
                className="min-w-0 truncate text-left text-[24px] font-bold leading-8 tracking-[-0.2px] text-sidebar-foreground transition-state hover:text-sidebar-muted"
              >
                {instance.name}
              </button>
              {running && (
                <StatusBadge
                  status="running"
                  className="shrink-0 dark:bg-cover-fallback/90"
                />
              )}
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2 text-[12px] leading-4 text-sidebar-foreground/95">
              <span className="rounded-full bg-cover-fallback/80 px-2.5 py-0.5 font-bold text-sidebar-foreground tabular-nums">
                {instance.mcVersion}
              </span>
              <span className="rounded-full bg-cover-fallback/80 px-2.5 py-0.5 font-bold text-sidebar-muted">
                {loaderLabel}
              </span>
              <span className="font-bold text-sidebar-foreground/95 tabular-nums">
                {lastPlayedLabel}
              </span>
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {(running || hasLog) && (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              onClick={() => onShowLog(instance)}
              className="text-sidebar-foreground/95 hover:bg-sidebar-hover hover:text-sidebar-foreground"
            >
              <ScrollText strokeWidth={1.75} />
              Show logs
            </Button>
          )}

          {running ? (
            <Button
              type="button"
              size="lg"
              variant="destructive"
              onClick={() => onKill(instance)}
            >
              <Square strokeWidth={1.75} />
              Stop
            </Button>
          ) : launching ? (
            <Button
              type="button"
              size="lg"
              disabled
              className="bg-hero-cta text-hero-cta-foreground"
            >
              <LoaderCircle className="animate-spin" strokeWidth={1.75} />
              Starting…
            </Button>
          ) : !installed ? (
            <Button
              type="button"
              size="lg"
              onClick={() => onInstall(instance)}
              disabled={installProgress !== null}
              className="bg-hero-cta text-hero-cta-foreground hover:bg-hero-cta/90"
            >
              <Download strokeWidth={1.75} />
              Install
            </Button>
          ) : (
            <Button
              type="button"
              size="lg"
              onClick={() => onPlay(instance)}
              className="bg-hero-cta text-hero-cta-foreground hover:bg-hero-cta/90"
            >
              <Play strokeWidth={1.75} />
              Play
            </Button>
          )}
        </div>
      </div>

      <div
        className="collapse-grid relative z-10"
        data-collapsed={installProgress === null ? "true" : "false"}
        aria-hidden={installProgress === null}
      >
        <div className="collapse-inner">
          <div className="pt-4">
            <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] leading-4">
              <span className="truncate text-sidebar-foreground/95">
                {installProgress?.stageLabel ?? ""}
              </span>
              <span className="shrink-0 font-mono font-bold text-sidebar-indicator tabular-nums">
                {installProgress?.percent ?? 0}%
              </span>
            </div>
            <Progress
              value={installProgress?.percent ?? 0}
              aria-label={`${instance.name} progress`}
              className="h-1.5 bg-white/15"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
