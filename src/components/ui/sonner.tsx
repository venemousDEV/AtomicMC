"use client"

// Sonner toaster, tuned to the app's colors. It follows the same resolved
// light or dark theme as the rest of the app. Toasts sit bottom-right, use a
// 12px radius and a decorative outline border (DESIGN.md section 6).

import { useEffect, useState } from "react";
import {
  CircleCheckIcon,
  InfoIcon,
  Loader2Icon,
  OctagonXIcon,
  TriangleAlertIcon,
} from "lucide-react"
import { Toaster as Sonner, type ToasterProps } from "sonner"

import { getResolvedTheme, subscribeTheme, type ResolvedTheme } from "@/lib/theme"

const Toaster = ({ ...props }: ToasterProps) => {
  const [theme, setTheme] = useState<ResolvedTheme>(() => getResolvedTheme())

  useEffect(() => {
    return subscribeTheme((_mode, resolvedTheme) => setTheme(resolvedTheme))
  }, [])

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      position="bottom-right"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      toastOptions={{
        classNames: {
          toast:
            "border border-border bg-popover text-popover-foreground text-[12px] leading-4 shadow-lg",
          description: "text-[12px] leading-4 text-muted-foreground",
          actionButton: "rounded-sm bg-primary text-primary-foreground text-[12px] font-bold",
          cancelButton:
            "rounded-sm border border-border bg-secondary text-secondary-foreground text-[12px] font-bold",
        },
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      {...props}
    />
  )
}

export { Toaster }
