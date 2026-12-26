import { useRef } from "react";
import { download, site } from "../data/content";
import { useDocumentTheme, usePalette } from "../hooks/useDocumentTheme";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { CtaCursor } from "./CtaCursor";
import { OsNote } from "./OsNote";
import { Reveal } from "./Reveal";
import { SparkCta } from "./SparkCta";
import LightRays from "./reactbits/LightRays";
import TrueFocus from "./reactbits/TrueFocus";

export function FinalCta() {
  const ctaRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();
  const documentTheme = useDocumentTheme();
  const palette = usePalette();

  return (
    <section
      aria-labelledby="final-cta-heading"
      className="relative overflow-hidden border-t border-border"
    >
      {!reduceMotion ? (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <LightRays
            raysOrigin="top-center"
            raysColor={palette.primary}
            raysSpeed={0.4}
            lightSpread={0.35}
            rayDensity={0.7}
            intensity={0.5}
            glow={0.3}
            haze={0.2}
            opacity={0.14}
            followMouse={false}
            cursorShadow={false}
            clickPulse={false}
            lightMode={documentTheme === "light"}
            maxDevicePixelRatio={1.5}
          />
        </div>
      ) : null}

      {/* Faint orbit rings, same decoration as the hero. */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 h-[820px] w-[820px] -translate-x-1/2 -translate-y-1/2"
        viewBox="0 0 820 820"
      >
        <circle className="orbit-line" cx="410" cy="410" r="380" strokeWidth="1" opacity="0.6" />
        <circle className="orbit-line" cx="410" cy="410" r="280" strokeWidth="1" opacity="0.45" />
        <circle className="orbit-line" cx="410" cy="410" r="180" strokeWidth="1" opacity="0.35" />
        <circle className="orbit-dot" cx="410" cy="30" r="4" />
        <circle className="orbit-dot" cx="608" cy="608" r="3" />
      </svg>

      <div className="relative mx-auto flex w-full max-w-site flex-col items-center px-4 py-20 text-center sm:px-6 sm:py-24">
        <Reveal className="flex flex-col items-center">
          {reduceMotion ? (
            <h2
              id="final-cta-heading"
              className="max-w-3xl text-display font-medium text-balance"
            >
              {site.finalCtaHeading}
            </h2>
          ) : (
            <TrueFocus
              as="h2"
              id="final-cta-heading"
              sentence={site.finalCtaHeading}
              focusStyle="underline"
              borderColor={palette.primary}
              glowColor={palette.primary}
              blurAmount={2}
              unfocusedOpacity={0.55}
              focusScale={1.02}
              animationDuration={0.45}
              pauseBetweenAnimations={1.8}
              className="max-w-3xl gap-[0.25em]! text-display font-medium text-balance"
              wordClassName="text-display! font-medium! leading-[1.03]!"
            />
          )}
          <p className="mt-5 max-w-xl text-lead text-muted-foreground">
            {site.finalCtaBody}
          </p>
          {/* The reticle scopes to the button itself, not the whole row. */}
          <div className="mt-8 flex w-full justify-center">
            <div ref={ctaRef} className="inline-flex max-w-full">
              <SparkCta />
            </div>
            <CtaCursor scopeRef={ctaRef} />
          </div>
          <p className="mt-4 text-meta text-muted-foreground">
            {download.meta} · {download.note}
          </p>
          <OsNote className="mt-2" />
        </Reveal>
      </div>
    </section>
  );
}
