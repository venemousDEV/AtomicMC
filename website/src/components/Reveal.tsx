import type { ReactNode } from "react";
import { useReducedMotion } from "../hooks/useReducedMotion";
import FadeContent from "./reactbits/FadeContent";

type RevealProps = {
  children: ReactNode;
  className?: string;
  delay?: number;
};

/**
 * Fades its children in once, when about a fifth of the block has scrolled
 * into view (React Bits FadeContent). With reduced motion the content is
 * shown immediately, with no fade.
 */
export function Reveal({ children, className, delay = 0 }: RevealProps) {
  const reduceMotion = useReducedMotion();

  if (reduceMotion) {
    return <div className={className}>{children}</div>;
  }

  return (
    <FadeContent
      className={className}
      effect="fade"
      duration={0.6}
      ease="power3.out"
      delay={delay}
      threshold={0.2}
      once
    >
      {children}
    </FadeContent>
  );
}
