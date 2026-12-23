import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * A page's title with its icon, styled the same on every page. On the CI's
 * pages (`ci:`) it takes the home page's display face; staff pages keep theirs.
 */
export function PageHeader({
  icon: Icon,
  title,
  description,
}: {
  icon: LucideIcon;
  title: string;
  description?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-1 ci:gap-2">
      <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight ci:gap-3 ci:font-display ci:text-4xl ci:font-bold ci:tracking-normal ci:md:text-5xl">
        <Icon className="size-6 text-primary ci:size-8 ci:text-ci-scarlet" aria-hidden />
        {title}
      </h1>
      {description && <p className="text-muted-foreground">{description}</p>}
    </header>
  );
}
