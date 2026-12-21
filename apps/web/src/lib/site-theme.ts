import { useMatches } from "@tanstack/react-router";

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    /** `plain`: the staff tools' light theme instead of the CI's (index.css `.ci`). */
    theme?: "plain";
  }
}

/** Whether the page wears the CI: every page but those whose route asks for `plain`. */
export function useCiTheme() {
  return useMatches({ select: (matches) => !matches.some((m) => m.staticData?.theme === "plain") });
}
