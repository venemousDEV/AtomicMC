import type { CSSProperties } from "react";
import { trust } from "../data/content";
import { useDocumentTheme, usePalette } from "../hooks/useDocumentTheme";
import { useReducedMotion } from "../hooks/useReducedMotion";
import { Reveal } from "./Reveal";
import AnimatedContent from "./reactbits/AnimatedContent";
import RippleGrid from "./reactbits/RippleGrid";
import ScrollReveal from "./reactbits/ScrollReveal";
import SpotlightCard from "./reactbits/SpotlightCard";

const cardStyle = {
  "--spotlight-card-surface": "var(--card)",
  "--spotlight-card-border": "var(--border)",
  "--spotlight-card-shadow": "none",
} as CSSProperties;

export function TrustStrip() {
  const reduceMotion = useReducedMotion();
  const documentTheme = useDocumentTheme();
  const palette = usePalette();

  return (
    <section
      aria-labelledby="trust-heading"
      className="relative overflow-hidden border-t border-border bg-surface-tint"
    >
      {!reduceMotion ? (
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <RippleGrid
            color={palette.primary}
            variant="dots"
            cellSize={28}
            lineWidth={1}
            opacity={0.1}
            glow={0.2}
            rippleStrength={0.6}
            autoRipple="center"
            rippleInterval={2.4}
            lightMode={documentTheme === "light"}
            mouseInteraction
            dpr={1.5}
          />
        </div>
      ) : null}

      <div className="relative mx-auto grid w-full max-w-site gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
        <div>
          <Reveal>
            <p className="text-meta font-medium text-muted-foreground">
              {trust.eyebrow}
            </p>
          </Reveal>
          <ScrollReveal
            id="trust-heading"
            containerClassName="mt-2! mb-0! text-balance"
            textClassName="text-h2! font-medium! text-left! leading-[1.1]!"
            splitBy="words"
            effect="fade"
            mode="scrub"
            enableBlur={false}
            baseOpacity={0.15}
            stagger={0.04}
            wordAnimationEnd="center center"
          >
            {trust.heading}
          </ScrollReveal>
          <Reveal delay={0.05}>
            <p className="mt-4 max-w-md text-lead text-muted-foreground">
              {trust.body}
            </p>
          </Reveal>
        </div>

        <AnimatedContent
          as="ul"
          className="grid list-none grid-cols-1 gap-x-8 gap-y-8 p-0 sm:grid-cols-2"
          distance={18}
          duration={0.6}
          ease="expo.out"
          stagger={0.07}
          threshold={0.15}
        >
          {trust.points.map((point) => {
            const Icon = point.icon;
            return (
              <li key={point.title} className="list-none">
                <SpotlightCard
                  theme={documentTheme}
                  spotlightColor="var(--primary)"
                  intensity={0.14}
                  spotlightSize={200}
                  borderGlow={0.5}
                  proximity={64}
                  className="h-full rounded-xl! p-4!"
                  style={cardStyle}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 flex-none items-center justify-center rounded-lg bg-muted text-primary">
                      <Icon
                        className="h-[18px] w-[18px]"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </span>
                    <h3 className="text-base leading-6 font-medium">
                      {point.title}
                    </h3>
                  </div>
                  <p className="mt-2 text-sm leading-6 text-muted-foreground">
                    {point.body}
                  </p>
                </SpotlightCard>
              </li>
            );
          })}
        </AnimatedContent>
      </div>
    </section>
  );
}
