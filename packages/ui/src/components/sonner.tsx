"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      // sonner's own CSS is unlayered, so utilities that replace it need `!`.
      className="toaster group font-sans!"
      icons={{
        success: (
          <CircleCheckIcon className="size-4 text-(--toast-accent)" />
        ),
        info: (
          <InfoIcon className="size-4 text-(--toast-accent)" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4 text-(--toast-accent)" />
        ),
        error: (
          <OctagonXIcon className="size-4 text-(--toast-accent)" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin text-(--toast-accent)" />
        ),
      }}
      style={
        {
          "--normal-text": "var(--popover-foreground)",
          "--border-radius": "calc(var(--radius) + 8px)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          // The colours derive from the accent, so they are set where it is.
          toast:
            "[--toast-accent:var(--muted-foreground)] [--normal-bg:color-mix(in_oklab,var(--toast-accent)_10%,var(--popover))] [--normal-border:color-mix(in_oklab,var(--toast-accent)_40%,transparent)] shadow-[0_8px_24px_-8px_#000,0_0_24px_-8px_color-mix(in_oklab,var(--toast-accent)_60%,transparent)]!",
          title: "font-semibold!",
          description: "text-foreground/70!",
          success: "[--toast-accent:var(--success)]!",
          warning: "[--toast-accent:var(--warning)]!",
          error: "[--toast-accent:var(--destructive)]!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
