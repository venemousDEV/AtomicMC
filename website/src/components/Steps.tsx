import { steps } from "../data/content";
import { Reveal } from "./Reveal";
import AnimatedContent from "./reactbits/AnimatedContent";

export function Steps() {
  return (
    <section aria-labelledby="steps-heading" className="border-t border-border">
      <div className="mx-auto w-full max-w-site px-4 py-16 sm:px-6 sm:py-20">
        <Reveal className="max-w-copy">
          <p className="text-meta font-medium text-muted-foreground">
            No complicated guides
          </p>
          <h2
            id="steps-heading"
            className="mt-2 text-h2 font-medium text-balance"
          >
            Three steps and you&apos;re in the game.
          </h2>
        </Reveal>

        <AnimatedContent
          as="ol"
          className="mt-10 grid list-none grid-cols-1 gap-8 p-0 md:grid-cols-3 md:gap-10"
          distance={18}
          duration={0.6}
          ease="expo.out"
          stagger={0.08}
          threshold={0.15}
        >
          {steps.map((step) => (
            <li key={step.number} className="list-none">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-card text-base font-medium text-primary tabular-nums">
                {step.number}
              </span>
              <h3 className="mt-4 text-h3 font-medium">{step.title}</h3>
              <p className="mt-2 max-w-sm text-base leading-7 text-muted-foreground">
                {step.body}
              </p>
            </li>
          ))}
        </AnimatedContent>

        <Reveal delay={0.1}>
          <p className="mt-10 text-meta text-muted-foreground">
            Requires Windows 10 or 11 (64-bit). Microsoft Edge WebView2 comes
            with Windows 11 and is installed on most Windows 10 PCs.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
