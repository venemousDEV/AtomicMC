import { ArrowRight } from "lucide-react";
import { scenarios } from "../data/content";
import { Reveal } from "./Reveal";
import AnimatedContent from "./reactbits/AnimatedContent";

export function ScenarioPicker() {
  return (
    <section
      aria-labelledby="scenarios-heading"
      className="border-t border-border"
    >
      <div className="mx-auto w-full max-w-site px-4 py-16 sm:px-6 sm:py-20">
        <Reveal className="max-w-copy">
          <p className="text-meta font-medium text-muted-foreground">
            Choose your path
          </p>
          <h2
            id="scenarios-heading"
            className="mt-2 text-h2 font-medium text-balance"
          >
            What do you want to do today?
          </h2>
          <p className="mt-3 text-lead text-muted-foreground">
            Skip the long feature list. Pick where you want to start.
          </p>
        </Reveal>

        <AnimatedContent
          as="ul"
          className="mt-8 grid list-none grid-cols-1 gap-3 p-0 sm:grid-cols-2 lg:grid-cols-5"
          distance={18}
          duration={0.6}
          ease="expo.out"
          stagger={0.07}
          threshold={0.15}
        >
          {scenarios.map((scenario) => {
            const Icon = scenario.icon;
            return (
              <li key={scenario.number} className="list-none">
                <a
                  href={scenario.href}
                  className="group flex h-full flex-col gap-3 rounded-xl border border-border bg-card p-4 no-underline transition-colors duration-150 hover:border-control-border"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-meta font-medium text-muted-foreground tabular-nums">
                      {scenario.number}
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-foreground transition-colors duration-150 group-hover:text-primary">
                      <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                  </span>
                  <span className="text-base leading-6 font-medium text-foreground">
                    {scenario.title}
                  </span>
                  <span className="flex-1 text-sm leading-5 text-muted-foreground">
                    {scenario.description}
                  </span>
                  <ArrowRight
                    className="arrow-nudge h-4 w-4 self-end text-muted-foreground"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </a>
              </li>
            );
          })}
        </AnimatedContent>
      </div>
    </section>
  );
}
