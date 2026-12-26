// The AtomicMC mark: the icon from the repository root, copied to
// public/atomicmc.png. Painted as a mask (see .logo-mark in index.css) so it
// takes the current text colour in both themes.

type LogoMarkProps = {
  className?: string;
};

export function LogoMark({ className = "h-8" }: LogoMarkProps) {
  return <span aria-hidden="true" className={`logo-mark ${className}`} />;
}

export function Logo({ href = "#top" }: { href?: string }) {
  return (
    <a
      href={href}
      className="inline-flex items-center gap-2.5 rounded-md text-foreground no-underline"
      aria-label="AtomicMC — back to top"
    >
      <LogoMark className="h-7 text-primary" />
      <span className="text-lg leading-none font-semibold">AtomicMC</span>
    </a>
  );
}
