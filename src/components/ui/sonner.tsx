"use client";

// Sonner toaster, styled to the design system: inverted toast (text color
// background), bottom center, 12px radius. Enter/exit motion lives in
// index.css so reduced-motion rules apply.

import { useEffect, useState } from "react";
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react";
import { Toaster as Sonner, type ToasterProps } from "sonner";

import {
  getResolvedTheme,
  subscribeTheme,
  type ResolvedTheme,
} from "@/lib/theme";

const Toaster = ({ ...props }: ToasterProps) => {
  const [theme, setTheme] = useState<ResolvedTheme>(() => getResolvedTheme());

  useEffect(() => {
    return subscribeTheme((_mode, resolvedTheme) => setTheme(resolvedTheme));
  }, []);

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      position="bottom-center"
      icons={{
        success: <CircleCheckIcon className="size-4" aria-hidden />,
        info: <InfoIcon className="size-4" aria-hidden />,
        warning: <TriangleAlertIcon className="size-4" aria-hidden />,
        error: <OctagonXIcon className="size-4" aria-hidden />,
        loading: (
          <Loader2Icon className="size-4 animate-spin" aria-hidden />
        ),
      }}
      toastOptions={{
        classNames: {
          toast:
            "rounded-lg border border-border bg-foreground text-background text-secondary",
          description: "text-meta text-background/70",
          actionButton:
            "rounded-md bg-primary px-3 text-secondary font-medium text-primary-foreground",
          cancelButton:
            "rounded-md border border-border bg-transparent px-3 text-secondary font-medium text-background",
        },
      }}
      style={
        {
          "--normal-bg": "var(--foreground)",
          "--normal-text": "var(--background)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius-lg)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
};

export { Toaster };
