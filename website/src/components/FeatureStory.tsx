import { useEffect, useRef, useState, type ComponentType } from "react";
import { AnimatePresence, m } from "motion/react";
import { Check } from "lucide-react";
import { features, type MockKey } from "../data/content";
import { EASE_IN, EASE_OUT } from "../lib/motion";
import { Reveal } from "./Reveal";
import { MockWindow } from "./mockups/MockWindow";
import { CrashDoctorMock } from "./mockups/CrashDoctorMock";
import { InstancesMock } from "./mockups/InstancesMock";
import { ModsMock } from "./mockups/ModsMock";
import { SharingMock } from "./mockups/SharingMock";
import { TimeMachineMock } from "./mockups/TimeMachineMock";

const MOCKS: Record<MockKey, ComponentType> = {
  instances: InstancesMock,
  mods: ModsMock,
  "time-machine": TimeMachineMock,
  "crash-doctor": CrashDoctorMock,
  sharing: SharingMock,
};

export function FeatureStory() {
  const [activeIndex, setActiveIndex] = useState(0);
  const stepsRef = useRef<(HTMLElement | null)[]>([]);
  const activeFeature = features[activeIndex];
  const ActiveMock = MOCKS[activeFeature.mock];

  // The active step is the last one whose top has crossed 45% of the viewport.
  // Works for normal scrolling and for jumps from the scenario cards.
  useEffect(() => {
    let frame = 0;

    const update = () => {
      frame = 0;
      const line = window.innerHeight * 0.45;
      let next = 0;
      stepsRef.current.forEach((element, index) => {
        if (element && element.getBoundingClientRect().top <= line) {
          next = index;
        }
      });
      setActiveIndex((current) => (current === next ? current : next));
    };

    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section
      id="features"
      aria-labelledby="features-heading"
      className="border-t border-border"
    >
      <div className="mx-auto w-full max-w-site px-4 py-16 sm:px-6 sm:py-20">
        <Reveal className="max-w-copy">
          <p className="text-meta font-medium text-muted-foreground">
            Look inside
          </p>
          <h2
            id="features-heading"
            className="mt-2 text-h2 font-medium text-balance"
          >
            Everything in its place.
          </h2>
          <p className="mt-3 text-lead text-muted-foreground">
            Scroll through what AtomicMC does. Every panel is a preview of the
            real launcher.
          </p>
        </Reveal>

        <div className="mt-10 lg:mt-14 lg:grid lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-16">
          {/* Steps. On large screens the stage on the right follows along. */}
          <div>
            {features.map((feature, index) => {
              const isActive = index === activeIndex;
              const Mock = MOCKS[feature.mock];
              return (
                <article
                  key={feature.id}
                  id={feature.id}
                  ref={(element) => {
                    stepsRef.current[index] = element;
                  }}
                  className="border-t border-border py-10 first:border-t-0 first:pt-0 lg:flex lg:min-h-[480px] lg:flex-col lg:justify-center lg:border-t-0 lg:py-0 lg:first:pt-0"
                >
                  <div className="flex items-center gap-3 text-meta font-medium">
                    <span
                      className={`tabular-nums transition-colors duration-200 ${
                        isActive ? "text-accent-text" : "text-muted-foreground"
                      }`}
                    >
                      {feature.step}
                    </span>
                    <span className="h-px w-6 bg-border" aria-hidden="true" />
                    <span className="text-muted-foreground">{feature.eyebrow}</span>
                  </div>

                  <h3
                    className={`mt-3 text-h3 font-medium text-balance transition-colors duration-200 ${
                      isActive ? "text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {feature.title}
                  </h3>
                  <p className="mt-3 max-w-lg text-base leading-7 text-muted-foreground">
                    {feature.body}
                  </p>

                  <ul className="mt-5 flex list-none flex-col gap-2 p-0">
                    {feature.points.map((point) => (
                      <li
                        key={point}
                        className="flex items-start gap-2.5 text-sm leading-5 text-foreground"
                      >
                        <Check
                          className="mt-0.5 h-4 w-4 flex-none text-muted-foreground"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        {point}
                      </li>
                    ))}
                  </ul>

                  {/* Stacked visual on phones and tablets */}
                  <Reveal className="mt-8 lg:hidden">
                    <MockWindow className="mock-3d overflow-hidden">
                      <Mock />
                    </MockWindow>
                  </Reveal>
                </article>
              );
            })}
          </div>

          {/* Sticky visual stage for large screens */}
          <div className="hidden lg:block">
            <div className="sticky top-24 flex h-[calc(100vh-7rem)] max-h-[640px] items-center">
              <div className="w-full">
                {/* Progress: one segment per feature */}
                <div className="mb-4 flex gap-1.5" aria-hidden="true">
                  {features.map((feature, index) => (
                    <span
                      key={feature.id}
                      className="h-1 flex-1 overflow-hidden rounded-full bg-muted"
                    >
                      <span
                        className="segment-fill block h-full w-full rounded-full bg-primary"
                        data-filled={index <= activeIndex}
                      />
                    </span>
                  ))}
                </div>

                <div className="relative h-[480px]">
                  <AnimatePresence initial={false}>
                    <m.div
                      key={activeFeature.id}
                      className="absolute inset-0"
                      initial={{ opacity: 0, y: 16 }}
                      animate={{
                        opacity: 1,
                        y: 0,
                        transition: { duration: 0.3, ease: EASE_OUT },
                      }}
                      exit={{
                        opacity: 0,
                        y: -8,
                        transition: { duration: 0.15, ease: EASE_IN },
                      }}
                    >
                      <MockWindow className="mock-3d h-full">
                        <ActiveMock />
                      </MockWindow>
                    </m.div>
                  </AnimatePresence>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
