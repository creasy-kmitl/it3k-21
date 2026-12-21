import { cn } from "@it3k/ui/lib/utils";
import type { ReactNode } from "react";

import { SiteFooter } from "./site-footer";
import { SiteHeader } from "./site-header";

/**
 * The home page's frame around any other page: its bar, a column for the
 * page, and its footer. `className` adjusts the column (`max-w-5xl`).
 */
export function SiteShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="flex min-h-svh w-full flex-col">
      <SiteHeader />
      <main
        className={cn(
          "mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-10",
          className,
        )}
      >
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
