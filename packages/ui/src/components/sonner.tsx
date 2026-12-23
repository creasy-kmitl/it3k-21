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
          <CircleCheckIcon className="size-5 text-success" />
        ),
        info: (
          <InfoIcon className="size-5 text-muted-foreground" />
        ),
        warning: (
          <TriangleAlertIcon className="size-5 text-warning" />
        ),
        error: (
          <OctagonXIcon className="size-5 text-destructive" />
        ),
        loading: (
          <Loader2Icon className="size-5 animate-spin text-muted-foreground" />
        ),
      }}
      style={
        {
          "--normal-bg":
            "color-mix(in oklab, var(--background) 85%, transparent)",
          "--normal-text": "var(--foreground)",
          "--normal-border":
            "color-mix(in oklab, var(--foreground) 10%, transparent)",
          "--border-radius": "calc(var(--radius) + 8px)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "items-start! gap-3! text-sm! shadow-2xl! backdrop-blur-md",
          icon: "mx-0! size-5!",
          description: "text-foreground/80!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
