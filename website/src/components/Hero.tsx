import { useRef } from "react";
import { m, type Variants } from "motion/react";
import { ArrowDown } from "lucide-react";
import { download, site } from "../data/content";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { EASE_OUT, staggerParent } from "../lib/motion";
import { CtaCursor } from "./CtaCursor";
import { HeroBackdrop } from "./HeroBackdrop";
import { LauncherMockup } from "./LauncherMockup";
import { OsNote } from "./OsNote";
import { SparkCta } from "./SparkCta";
import BlurText from "./reactbits/BlurText";
import SplitText from "./reactbits/SplitText";

const textParent = staggerParent(0.07, 0.12);

const textItem: Variants = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.6, ease: EASE_OUT },
  },
};

const mockEnter: Variants = {
  hidden: { opacity: 0, y: 24, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.7, ease: EASE_OUT, delay: 0.25 },
  },
};

export function Hero() {
  const ctaRef = useRef<HTMLDivElement>(null);
  const reduceMotion = useReducedMotion();

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative overflow-hidden"
    >
      {/* Interactive dot lattice: the decorative backdrop for the whole hero. */}
      <HeroBackdrop />

      <div className="relative mx-auto w-full max-w-site px-4 pt-12 pb-16 sm:px-6 sm:pt-16 lg:pt-20 lg:pb-24">
        <m.div
          className="mx-auto flex max-w-3xl flex-col items-center text-center"
          variants={textParent}
          initial="hidden"
          animate="visible"
        >
          <m.p
            variants={textItem}
            className="mb-5 inline-flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-meta font-medium text-muted-foreground"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" />
            Minecraft: Java Edition launcher for Windows
          </m.p>

          <h1 id="hero-heading" className="text-display font-medium">
            <SplitText
              tag="span"
              text={site.headlineLines[0]}
              className="-mb-[0.22em] pb-[0.22em]"
              display="block"
              splitType="words"
              delay={60}
              duration={0.85}
              ease="expo.out"
              trigger="load"
            />
            {" "}
            <SplitText
              tag="span"
              text={site.headlineLines[1]}
              className="-mb-[0.22em] pb-[0.22em] text-muted-foreground"
              display="block"
              splitType="words"
              delay={60}
              duration={0.85}
              ease="expo.out"
              trigger="load"
            />
          </h1>

          {reduceMotion ? (
            <m.p
              variants={textItem}
              className="mt-6 max-w-[620px] text-lead text-pretty text-muted-foreground"
            >
              {site.subhead}
            </m.p>
          ) : (
            <m.div variants={textItem} className="mt-6 w-full max-w-[620px]">
              <BlurText
                text={site.subhead}
                trigger="load"
                animateBy="words"
                delay={35}
                stepDuration={0.4}
                blur={8}
                distance={24}
                className="justify-center text-lead text-pretty text-muted-foreground"
              />
            </m.div>
          )}

          <m.div
            ref={ctaRef}
            variants={textItem}
            className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row"
          >
            <SparkCta className="w-full sm:w-auto" linkClassName="w-full sm:w-auto" />
            <a
              href="#features"
              className="btn btn-secondary btn-lg cursor-target w-full sm:w-auto"
            >
              See what&apos;s inside
              <ArrowDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </a>
            {/* Reticle cursor for this call-to-action row only. */}
            <CtaCursor scopeRef={ctaRef} />
          </m.div>

          <m.p variants={textItem} className="mt-4 text-meta text-muted-foreground">
            {download.meta} · {download.note}
          </m.p>
          <OsNote className="mt-2 text-center" />
        </m.div>

        {/* Interactive launcher preview */}
        <m.div
          className="relative mx-auto mt-10 w-full max-w-[900px] sm:mt-12"
          variants={mockEnter}
          initial="hidden"
          animate="visible"
        >
          <LauncherMockup />
        </m.div>
      </div>
    </section>
  );
}
