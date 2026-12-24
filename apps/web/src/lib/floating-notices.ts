import { useMatches } from "@tanstack/react-router";

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    /** `inline`: the page shows the cookie and offline notices itself; floating ones would cover its controls. */
    notices?: "inline";
  }
}

/** Whether notices float over the page: on every page but those whose route shows them `inline`. */
export function useFloatingNotices() {
  return useMatches({
    select: (matches) => !matches.some((m) => m.staticData?.notices === "inline"),
  });
}
