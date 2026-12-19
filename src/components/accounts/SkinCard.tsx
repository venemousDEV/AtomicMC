// One card in the Skins grid: a flip card whose front shows the skin as the
// flat front view, and swaps in a small rotating 3D player while the card is
// hovered or focused (loaded on demand, so the grid never holds more than a
// context or two of WebGL). The back lists the skin's details. Below it are
// the name and model, the "Use for" select listing the offline accounts and
// the card menu (Rename, Change model, Delete).

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import {
  EllipsisVertical,
  LoaderCircle,
  Pencil,
  RefreshCw,
  Trash2,
} from "lucide-react";

import FlipCard from "@/components/reactbits/FlipCard";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useI18n } from "@/i18n";
import type { Account } from "@/lib/accounts";
import {
  readSkinPng,
  type SkinEntry,
  type SkinModel,
} from "@/lib/skins";

// The 3D viewer pulls in three.js and its loaders, so it is a separate chunk
// fetched the first time a card is hovered or focused.
const ModelViewer = lazy(() => import("@/components/reactbits/ModelViewer"));

/** Logical size of the flat front view: 16 x 32 skin pixels. */
const VIEW_WIDTH = 16;
const VIEW_HEIGHT = 32;
/** Whole-pixel scale of the canvas backing store. */
const SCALE = 4;

interface SkinCardProps {
  skin: SkinEntry;
  /** Offline accounts that can use this skin. */
  accounts: Account[];
  /** UUIDs of the accounts currently using this skin. */
  usedBy: string[];
  /** True while a change for this skin is being saved. */
  busy: boolean;
  onRename: (skin: SkinEntry) => void;
  onChangeModel: (skin: SkinEntry) => void;
  onDelete: (skin: SkinEntry) => void;
  /** `null` clears the skin from every account that uses it. */
  onUseFor: (skin: SkinEntry, accountUuid: string | null) => void;
}

/** One skin card in the Skins section grid. */
export function SkinCard({
  skin,
  accounts,
  usedBy,
  busy,
  onRename,
  onChangeModel,
  onDelete,
  onUseFor,
}: SkinCardProps) {
  const { t } = useI18n();
  const otherModel: SkinModel = skin.model === "classic" ? "slim" : "classic";
  const selectId = `skin-use-${skin.id}`;
  // The 3D preview only runs for the card the pointer or keyboard is on, and
  // stops while the card shows its back.
  const [engaged, setEngaged] = useState(false);
  const [flipped, setFlipped] = useState(false);

  // Radix Select does not allow an empty string value, so "no account" gets
  // a sentinel that is mapped to null when picked.
  const NONE = "__none__";
  const currentAccount =
    usedBy.find((uuid) => accounts.some((account) => account.uuid === uuid)) ??
    null;
  const selectValue = currentAccount ?? NONE;
  const modelLabel = t(
    skin.model === "slim" ? "skins.model.slim" : "skins.model.classic",
  );
  const userNames = usedBy
    .map((uuid) => accounts.find((account) => account.uuid === uuid)?.username)
    .filter((name): name is string => name !== undefined);
  const usedByLabel =
    userNames.length === 0
      ? t("skins.notUsed")
      : `Used by ${userNames.join(", ")}`;
  const addedLabel = new Date(skin.addedMs).toLocaleDateString();

  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <div
        className="relative"
        onPointerEnter={() => setEngaged(true)}
        onPointerLeave={() => setEngaged(false)}
        onFocus={() => setEngaged(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setEngaged(false);
          }
        }}
      >
        {/* React Bits FlipCard: the preview flips over to the skin details. */}
        <FlipCard
          axis="y"
          width="100%"
          height={160}
          radius={8}
          background="var(--card)"
          color="var(--foreground)"
          draggable={false}
          flipOnClick
          onFlipChange={setFlipped}
          ariaLabel={t("skins.previewAlt", { name: skin.name })}
          front={
            <SkinModelPreview
              skinId={skin.id}
              model={skin.model}
              label={t("skins.previewAlt", { name: skin.name })}
              active={engaged && !flipped}
            />
          }
          back={
            <div className="flex h-full w-full flex-col justify-center gap-1.5 bg-card p-3 text-left">
              <div className="flex min-w-0 flex-col gap-0.5">
                <h3 className="truncate text-body font-medium text-foreground">
                  {skin.name}
                </h3>
                <p className="text-meta text-muted-foreground">{modelLabel}</p>
              </div>
              <p className="text-meta text-muted-foreground">
                Added {addedLabel}
              </p>
              <p className="text-meta text-muted-foreground">{usedByLabel}</p>
            </div>
          }
        />
        <div className="absolute top-1.5 right-1.5 z-[1]">
          <DropdownMenu>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={busy}
                    aria-label={t("skins.actions", { name: skin.name })}
                  >
                    {busy ? (
                      <LoaderCircle
                        className="animate-spin"
                        strokeWidth={1.75}
                        aria-hidden
                      />
                    ) : (
                      <EllipsisVertical strokeWidth={1.75} aria-hidden />
                    )}
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent side="bottom">
                {t("skins.actionsShort")}
              </TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="min-w-48">
              <DropdownMenuItem
                disabled={busy}
                onSelect={() => onRename(skin)}
              >
                <Pencil strokeWidth={1.75} aria-hidden />
                {t("skins.rename")}
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={busy}
                onSelect={() => onChangeModel(skin)}
              >
                <RefreshCw strokeWidth={1.75} aria-hidden />
                {t("skins.changeModel", {
                  model: t(
                    otherModel === "slim"
                      ? "skins.model.slim"
                      : "skins.model.classic",
                  ),
                })}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                disabled={busy}
                onSelect={() => onDelete(skin)}
              >
                <Trash2 strokeWidth={1.75} aria-hidden />
                {t("skins.delete")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-0.5">
        <h3 className="truncate text-body font-medium text-foreground">
          {skin.name}
        </h3>
        <p className="text-meta text-muted-foreground">{modelLabel}</p>
      </div>

      <div className="flex min-w-0 flex-col gap-1.5">
        <Label htmlFor={selectId} className="text-meta text-muted-foreground">
          {t("skins.useFor")}
        </Label>
        <Select
          value={selectValue}
          disabled={busy || accounts.length === 0}
          onValueChange={(value) =>
            onUseFor(skin, value === NONE ? null : value)
          }
        >
          <SelectTrigger
            id={selectId}
            size="sm"
            aria-label={t("skins.useForLabel", { name: skin.name })}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{t("skins.notUsed")}</SelectItem>
            {accounts.map((account) => (
              <SelectItem key={account.uuid} value={account.uuid}>
                {account.username}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {accounts.length === 0 && (
          <p className="text-meta text-muted-foreground">
            {t("skins.needOfflineAccount")}
          </p>
        )}
      </div>
    </article>
  );
}

/**
 * The front of the flip card: the flat front view by default; while `active`
 * (the card is hovered or focused) the skin PNG is loaded and handed to the
 * lazily imported React Bits ModelViewer, which renders it as a rotating
 * blocky 3D player. If WebGL is unavailable the viewer shows the flat view.
 */
function SkinModelPreview({
  skinId,
  model,
  label,
  active,
}: {
  skinId: string;
  model: SkinModel;
  label: string;
  active: boolean;
}) {
  const [skinUrl, setSkinUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let url: string | null = null;

    async function load() {
      try {
        const bytes = await readSkinPng(skinId);
        if (cancelled) return;
        url = URL.createObjectURL(
          new Blob([new Uint8Array(bytes)], { type: "image/png" }),
        );
        setSkinUrl(url);
      } catch (err: unknown) {
        console.error("Could not load the skin preview", err);
      }
    }

    void load();
    return () => {
      cancelled = true;
      if (url !== null) URL.revokeObjectURL(url);
      setSkinUrl(null);
    };
  }, [skinId, active]);

  return (
    <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-lg bg-muted">
      {active && skinUrl !== null ? (
        <Suspense
          fallback={<SkinPreview skinId={skinId} model={model} label={label} />}
        >
          <ModelViewer
            skinUrl={skinUrl}
            skinModel={model}
            width="100%"
            height="100%"
            autoRotate
            autoRotateSpeed={0.4}
            autoRotateDelay={1.5}
            dragRotate={false}
            zoom={false}
            fit={0.95}
            startAngle={-26}
            tilt={10}
            exposure={1.15}
            resetOnDoubleClick={false}
            fallback={<SkinPreview skinId={skinId} model={model} label={label} />}
          />
        </Suspense>
      ) : (
        <SkinPreview skinId={skinId} model={model} label={label} />
      )}
    </div>
  );
}

/** Draws the flat front view of a skin from its PNG onto a canvas. */
function SkinPreview({
  skinId,
  model,
  label,
}: {
  skinId: string;
  model: SkinModel;
  label: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let cancelled = false;
    let url: string | null = null;

    async function draw() {
      try {
        const bytes = await readSkinPng(skinId);
        if (cancelled) return;
        url = URL.createObjectURL(
          new Blob([new Uint8Array(bytes)], { type: "image/png" }),
        );
        const image = new Image();
        image.src = url;
        await image.decode();
        if (cancelled) return;
        const canvas = canvasRef.current;
        if (canvas !== null) drawSkinFront(canvas, image, model);
      } catch (err: unknown) {
        console.error("Could not draw the skin preview", err);
      } finally {
        if (url !== null) URL.revokeObjectURL(url);
      }
    }

    void draw();
    return () => {
      cancelled = true;
      if (url !== null) URL.revokeObjectURL(url);
    };
  }, [skinId, model]);

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={label}
      width={VIEW_WIDTH * SCALE}
      height={VIEW_HEIGHT * SCALE}
      className="h-28 w-auto [image-rendering:pixelated]"
    />
  );
}

/**
 * Paints the front faces of head, body, arms and legs onto `canvas` at 4x
 * scale without smoothing, then the outer layer (hat, jacket, sleeves,
 * pants) on top. Skins from 1.8+ are 64x64 and store both limbs; older
 * 64x32 skins mirror the right arm and leg for the left side and only have
 * a hat layer.
 */
function drawSkinFront(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  model: SkinModel,
) {
  const found = canvas.getContext("2d");
  if (found === null) return;
  const context: CanvasRenderingContext2D = found;

  canvas.width = VIEW_WIDTH * SCALE;
  canvas.height = VIEW_HEIGHT * SCALE;
  context.imageSmoothingEnabled = false;
  context.clearRect(0, 0, canvas.width, canvas.height);
  context.scale(SCALE, SCALE);

  const legacy = image.naturalHeight === 32;
  const armWidth = model === "slim" ? 3 : 4;

  /** Copies one rectangle of the skin PNG to the view; `flip` mirrors it. */
  function paint(
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
    flip = false,
  ) {
    if (!flip) {
      context.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
      return;
    }
    context.save();
    context.translate(dx + dw, dy);
    context.scale(-1, 1);
    context.drawImage(image, sx, sy, sw, sh, 0, 0, dw, dh);
    context.restore();
  }

  // Head and body (the same rectangles in both skin layouts).
  paint(8, 8, 8, 8, 4, 0, 8, 8);
  paint(20, 20, 8, 12, 4, 8, 8, 12);

  // Right arm and right leg.
  paint(44, 20, armWidth, 12, 4 - armWidth, 8, armWidth, 12);
  paint(4, 20, 4, 12, 4, 20, 4, 12);

  if (legacy) {
    // 64x32: the left arm and leg are mirrors of the right ones.
    paint(44, 20, armWidth, 12, 12, 8, armWidth, 12, true);
    paint(4, 20, 4, 12, 8, 20, 4, 12, true);
  } else {
    // 64x64: the left arm and leg have their own textures.
    paint(36, 52, armWidth, 12, 12, 8, armWidth, 12);
    paint(20, 52, 4, 12, 8, 20, 4, 12);
  }

  // Outer layer ("3D" parts: hat, jacket, sleeves, pants) is drawn on top;
  // transparent pixels leave the base layer visible.
  if (legacy) {
    // 64x32 skins only have the hat layer.
    paint(32, 0, 8, 8, 4, 0, 8, 8);
    return;
  }
  paint(40, 8, 8, 8, 4, 0, 8, 8);
  paint(20, 36, 8, 12, 4, 8, 8, 12);
  paint(44, 36, armWidth, 12, 4 - armWidth, 8, armWidth, 12);
  paint(4, 36, 4, 12, 4, 20, 4, 12);
  paint(52, 52, armWidth, 12, 12, 8, armWidth, 12);
  paint(4, 52, 4, 12, 8, 20, 4, 12);
}
