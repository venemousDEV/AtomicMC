import { useReducedMotion } from "../hooks/useReducedMotion";
import { useDocumentTheme, usePalette } from "../hooks/useDocumentTheme";
import { Download } from "lucide-react";
import { download } from "../data/content";
import ClickSpark from "./reactbits/ClickSpark";
import Magnet from "./reactbits/Magnet";
import StarBorder from "./reactbits/StarBorder";

type SparkCtaProps = {
  /** Applied to the ClickSpark wrapper, which is the layout box. */
  className?: string;
  /** Applied to the link itself, for width rules at different breakpoints. */
  linkClassName?: string;
  /** True inside the inverted band, so canvas colours match it. */
  inverted?: boolean;
};

/**
 * The primary "Get AtomicMC" button: a StarBorder star trail around the solid
 * patina button, a gentle Magnet pull toward the pointer, and a ClickSpark
 * burst on click. Colours come from the theme tokens (following the inverted
 * band when `inverted` is set), and the motion is switched off for reduced
 * motion.
 */
export function SparkCta({ className, linkClassName, inverted = false }: SparkCtaProps) {
  const reduceMotion = useReducedMotion();
  const documentTheme = useDocumentTheme();
  const palette = usePalette(inverted);
  // Canvas blend hints: inside the inverted band the polarity is flipped.
  const starTheme = inverted
    ? documentTheme === "dark"
      ? "light"
      : "dark"
    : documentTheme;

  return (
    <ClickSpark
      className={className}
      sparkColor={[palette.primary, palette.primaryForeground]}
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
      <Magnet
        disabled={Boolean(reduceMotion)}
        padding={64}
        magnetStrength={3}
        maxOffset={14}
        scale={1.03}
        wrapperClassName={linkClassName}
        innerClassName="flex"
      >
        <StarBorder
          as="a"
          href={download.href}
          download={download.fileName}
          className={["btn btn-primary btn-lg btn-star cursor-target", linkClassName]
            .filter(Boolean)
            .join(" ")}
          color={palette.primary}
          trailColor={palette.primaryForeground}
          backgroundColor="color-mix(in srgb, var(--primary) 94%, var(--background))"
          textColor="var(--primary-foreground)"
          borderColor="color-mix(in srgb, var(--primary) 45%, transparent)"
          duration={5}
          radius={8}
          thickness={1}
          glow={0.4}
          sparkle={false}
          theme={starTheme}
        >
          <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {download.label}
        </StarBorder>
      </Magnet>
    </ClickSpark>
  );
}
