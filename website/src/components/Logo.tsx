// PLACEHOLDER LOGO. Replace the shapes in LogoMark with the real AtomicMC
// mark when it arrives; the favicon in public/favicon.svg mirrors it.

type LogoMarkProps = {
  className?: string;
};

export function LogoMark({ className = "h-8 w-8" }: LogoMarkProps) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <g
        stroke="var(--primary-foreground)"
        fill="none"
        strokeWidth="1.8"
        strokeLinecap="round"
      >
        <ellipse
          cx="16"
          cy="16"
          rx="10.5"
          ry="4.2"
          transform="rotate(-35 16 16)"
        />
        <ellipse
          cx="16"
          cy="16"
          rx="10.5"
          ry="4.2"
          transform="rotate(35 16 16)"
          opacity="0.75"
        />
      </g>
      <circle cx="16" cy="16" r="3.4" fill="var(--primary-foreground)" />
    </svg>
  );
}

export function Logo({ href = "#top" }: { href?: string }) {
  return (
    <a
      href={href}
      className="inline-flex items-center gap-2.5 rounded-md text-foreground no-underline"
      aria-label="AtomicMC — back to top"
    >
      <LogoMark className="h-8 w-8" />
      <span className="text-lg leading-none font-semibold">AtomicMC</span>
    </a>
  );
}
