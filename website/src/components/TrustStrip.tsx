import { trust } from "../data/content";
import { Reveal } from "./Reveal";
import AnimatedContent from "./reactbits/AnimatedContent";

export function TrustStrip() {
  return (
    <section
      aria-labelledby="trust-heading"
      className="border-t border-border"
    >
      <div className="mx-auto grid w-full max-w-site gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
        <Reveal>
          <p className="text-meta font-medium text-muted-foreground">
            {trust.eyebrow}
          </p>
          <h2
            id="trust-heading"
            className="mt-2 text-h2 font-medium text-balance"
          >
            {trust.heading}
          </h2>
          <p className="mt-4 max-w-md text-lead text-muted-foreground">
            {trust.body}
          </p>
        </Reveal>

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
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted text-primary">
                  <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-base leading-6 font-medium">
                  {point.title}
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                  {point.body}
                </p>
              </li>
            );
          })}
        </AnimatedContent>
      </div>
    </section>
  );
}
