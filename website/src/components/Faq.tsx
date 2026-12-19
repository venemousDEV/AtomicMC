import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { faqs } from "../data/content";
import { Reveal } from "./Reveal";

export function Faq() {
  // One answer open at a time; the first is open so the section never looks dead.
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <section id="faq" aria-labelledby="faq-heading" className="border-t border-border">
      <div className="mx-auto grid w-full max-w-site gap-10 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <Reveal>
          <p className="text-meta font-medium text-muted-foreground">Questions</p>
          <h2 id="faq-heading" className="mt-2 text-h2 font-medium text-balance">
            Good to know.
          </h2>
          <p className="mt-3 max-w-sm text-base leading-7 text-muted-foreground">
            Short answers to the things people ask before installing AtomicMC.
          </p>
        </Reveal>

        <Reveal delay={0.05}>
          <ul className="m-0 list-none border-t border-border p-0">
            {faqs.map((faq, index) => {
              const isOpen = openIndex === index;
              const buttonId = `faq-button-${index}`;
              const panelId = `faq-panel-${index}`;
              return (
                <li key={faq.question} className="list-none border-b border-border">
                  <h3 className="m-0 text-base leading-6 font-medium">
                    <button
                      id={buttonId}
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={panelId}
                      onClick={() => setOpenIndex(isOpen ? null : index)}
                      className="flex w-full items-center justify-between gap-4 rounded-md py-4 text-left text-base font-medium text-foreground"
                    >
                      {faq.question}
                      <ChevronDown
                        className={`h-4 w-4 flex-none text-muted-foreground transition-transform duration-200 ${
                          isOpen ? "rotate-180" : "rotate-0"
                        }`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </button>
                  </h3>
                  <div
                    id={panelId}
                    role="region"
                    aria-labelledby={buttonId}
                    className="collapse-grid"
                    data-open={isOpen}
                    inert={!isOpen}
                  >
                    <div className="collapse-inner">
                      <p className="max-w-copy pr-8 pb-4 text-sm leading-6 text-muted-foreground">
                        {faq.answer}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}
