import { m, type Variants } from "motion/react";
import { ArrowDown } from "lucide-react";
import { download, facts, site } from "../data/content";
import { EASE_OUT, staggerParent } from "../lib/motion";
import { LauncherMockup } from "./LauncherMockup";
import { SparkCta } from "./SparkCta";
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
  return (
    <section
      aria-labelledby="hero-heading"
      className="relative overflow-hidden"
    >
      {/* Faint orbit rings: decoration only, no color or motion needed. */}
      <svg
        aria-hidden="true"
        className="pointer-events-none absolute top-[360px] left-1/2 hidden h-[900px] w-[900px] -translate-x-1/2 md:block"
        viewBox="0 0 900 900"
      >
        <circle className="orbit-line" cx="450" cy="450" r="420" strokeWidth="1" opacity="0.7" />
        <circle className="orbit-line" cx="450" cy="450" r="320" strokeWidth="1" opacity="0.55" />
        <circle className="orbit-line" cx="450" cy="450" r="220" strokeWidth="1" opacity="0.4" />
        <circle className="orbit-dot" cx="450" cy="30" r="5" />
        <circle className="orbit-dot" cx="677" cy="682" r="4" />
        <circle className="orbit-dot" cx="208" cy="258" r="3" />
      </svg>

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

          <m.p
            variants={textItem}
            className="mt-6 max-w-[620px] text-lead text-pretty text-muted-foreground"
          >
            {site.subhead}
          </m.p>

          <m.div
            variants={textItem}
            className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row"
          >
            <SparkCta className="w-full sm:w-auto" linkClassName="w-full sm:w-auto" />
            <a href="#features" className="btn btn-secondary btn-lg w-full sm:w-auto">
              See what&apos;s inside
              <ArrowDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </a>
          </m.div>

          <m.p variants={textItem} className="mt-4 text-meta text-muted-foreground">
            {download.meta} · {download.note}
          </m.p>

          <m.ul
            variants={textItem}
            className="mt-8 flex list-none flex-wrap justify-center gap-2 p-0"
          >
            {facts.map((fact) => {
              const Icon = fact.icon;
              return (
                <li
                  key={fact.label}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-meta font-medium text-foreground"
                >
                  <Icon
                    className="h-3.5 w-3.5 text-muted-foreground"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  {fact.label}
                </li>
              );
            })}
          </m.ul>
        </m.div>

        {/* Interactive launcher preview */}
        <m.div
          className="relative mx-auto mt-12 w-full max-w-[900px] sm:mt-14"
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
