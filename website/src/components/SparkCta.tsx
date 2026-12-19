import { useReducedMotion } from "motion/react";
import { Download } from "lucide-react";
import { download } from "../data/content";
import ClickSpark from "./reactbits/ClickSpark";

type SparkCtaProps = {
  /** Applied to the ClickSpark wrapper, which is the layout box. */
  className?: string;
  /** Applied to the link itself, for width rules at different breakpoints. */
  linkClassName?: string;
};

/**
 * The primary "Get AtomicMC" button with a small ClickSpark burst on click.
 * Spark colours come from the theme tokens, so the burst follows dark/light
 * mode, and it is switched off entirely for reduced motion.
 */
export function SparkCta({ className, linkClassName }: SparkCtaProps) {
  const reduceMotion = useReducedMotion();

  return (
    <ClickSpark
      className={className}
      sparkColor={["var(--primary)", "var(--primary-foreground)"]}
      sparkCount={9}
      sparkSize={11}
      sparkRadius={26}
      sparkWidth={1.75}
      duration={420}
      easing="ease-out"
      shape="line"
      randomness={0.25}
      glow={0}
      ring={false}
      disabled={Boolean(reduceMotion)}
    >
      <a
        href={download.href}
        download={download.fileName}
        className={["btn btn-primary btn-lg", linkClassName]
          .filter(Boolean)
          .join(" ")}
      >
        <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        {download.label}
      </a>
    </ClickSpark>
  );
}
