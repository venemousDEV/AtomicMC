import type { ReactNode } from "react";
import { Minus, Square, X } from "lucide-react";
import { LogoMark } from "../Logo";

/** Title bar shared by every launcher mockup: logo, name, window controls. */
export function MockTitleBar() {
  return (
    <div
      className="flex h-10 items-center gap-2 border-b border-border bg-sidebar px-3 text-sidebar-foreground"
      aria-hidden="true"
    >
      <LogoMark className="h-[18px] w-[18px]" />
      <span className="text-meta font-medium">atomicmc</span>
      <div className="ml-auto flex items-center text-sidebar-muted">
        <span className="flex h-7 w-7 items-center justify-center">
          <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
        </span>
        <span className="flex h-7 w-7 items-center justify-center">
          <Square className="h-3 w-3" strokeWidth={1.75} />
        </span>
        <span className="flex h-7 w-7 items-center justify-center">
          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
        </span>
      </div>
    </div>
  );
}

type MockWindowProps = {
  children: ReactNode;
  className?: string;
};

/** Solid window frame used for all product mockups (no shadows, no blur). */
export function MockWindow({ children, className = "" }: MockWindowProps) {
  return (
    <div
      className={`flex flex-col overflow-hidden rounded-xl border border-border bg-card ${className}`}
    >
      <MockTitleBar />
      {children}
    </div>
  );
}

/** Small reusable pieces used inside the feature mockups. */

export function MockTile({
  tint,
  children,
  className = "h-8 w-8 rounded-md",
}: {
  tint: 1 | 2 | 3 | 4 | 5 | 6;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      data-tint={tint}
      className={`tint-tile inline-flex flex-none items-center justify-center ${className}`}
    >
      {children}
    </span>
  );
}

type ToggleProps = {
  on: boolean;
  /** When given, the toggle is a real switch button. */
  onToggle?: () => void;
  /** Accessible name for the interactive switch. */
  label?: string;
};

export function Toggle({ on, onToggle, label }: ToggleProps) {
  const className = `inline-flex h-5 w-9 flex-none items-center rounded-full p-0.5 transition-colors duration-150 ${
    on ? "bg-primary" : "bg-muted-foreground"
  }`;
  const knob = (
    <span
      className={`block h-4 w-4 rounded-full bg-card transition-transform duration-150 ${
        on ? "translate-x-4" : "translate-x-0"
      }`}
    />
  );

  if (onToggle) {
    return (
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={onToggle}
        className={className}
      >
        {knob}
      </button>
    );
  }

  return <span className={className}>{knob}</span>;
}

export function Progress({ value }: { value: number }) {
  return (
    <span className="block h-2 w-full overflow-hidden rounded-full bg-muted">
      <span
        className="block h-full origin-left rounded-full bg-primary"
        style={{ transform: `scaleX(${value})` }}
      />
    </span>
  );
}
