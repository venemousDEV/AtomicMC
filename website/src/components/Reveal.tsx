import { m } from "motion/react";
import type { ReactNode } from "react";
import { EASE_OUT } from "../lib/motion";

type RevealProps = {
  children: ReactNode;
  className?: string;
  delay?: number;
};

/**
 * Fades and lifts its children once, when about a fifth of the block has
 * scrolled into view. MotionConfig disables the rise for reduced motion.
 */
export function Reveal({ children, className, delay = 0 }: RevealProps) {
  return (
    <m.div
      className={className}
      initial={{ opacity: 0, y: 16 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.6, ease: EASE_OUT, delay }}
    >
      {children}
    </m.div>
  );
}
