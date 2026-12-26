import { steps } from "../data/content";
import { Reveal } from "./Reveal";
import AnimatedContent from "./reactbits/AnimatedContent";
import CountUp from "./reactbits/CountUp";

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
          className="mt-8 grid list-none grid-cols-1 gap-6 border-y border-border py-6 p-0 md:grid-cols-3 md:gap-0"
          distance={18}
          duration={0.6}
          ease="expo.out"
          stagger={0.08}
          threshold={0.15}
        >
          {steps.map((step, index) => (
            <li
              key={step.number}
              className={`list-none md:px-6 ${index === 0 ? "md:pl-0" : "md:border-l md:border-border"} ${index === steps.length - 1 ? "md:pr-0" : ""}`}
            >
              <div className="flex items-baseline gap-2.5">
                <span className="text-meta font-medium text-primary tabular-nums">
                  <CountUp to={index + 1} trigger="view" duration={1.2} />
                </span>
                <h3 className="text-base leading-6 font-medium">{step.title}</h3>
              </div>
              <p className="mt-1.5 max-w-sm text-sm leading-6 text-muted-foreground">
                {step.body}
              </p>
            </li>
          ))}
        </AnimatedContent>

        <Reveal delay={0.1}>
          <p className="mt-6 text-meta text-muted-foreground">
            Requires Windows 10 or 11 (64-bit). Microsoft Edge WebView2 comes
            with Windows 11 and is installed on most Windows 10 PCs.
          </p>
        </Reveal>
      </div>
    </section>
  );
}
