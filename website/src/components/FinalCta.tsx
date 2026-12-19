import { download, site } from "../data/content";
import { Reveal } from "./Reveal";
import { SparkCta } from "./SparkCta";

export function FinalCta() {
  return (
    <section
      aria-labelledby="final-cta-heading"
      className="relative overflow-hidden border-t border-border"
    >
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
          <h2
            id="final-cta-heading"
            className="max-w-3xl text-display font-medium text-balance"
          >
            {site.finalCtaHeading}
          </h2>
          <p className="mt-5 max-w-xl text-lead text-muted-foreground">
            {site.finalCtaBody}
          </p>
          <SparkCta className="mt-8 w-full" />
          <p className="mt-4 text-meta text-muted-foreground">
            {download.meta} · {download.note}
          </p>
        </Reveal>
      </div>
    </section>
  );
}
