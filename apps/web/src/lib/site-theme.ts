import { useMatches } from "@tanstack/react-router";

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    /** `plain`: staff tools, which skip the CI's poster lettering (index.css `ci:`). */
    theme?: "plain";
  }
}

/** Whether the page wears the CI: every page but those whose route asks for `plain`. */
export function useCiTheme() {
  return useMatches({ select: (matches) => !matches.some((m) => m.staticData?.theme === "plain") });
}
