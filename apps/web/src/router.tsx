import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter as createTanStackRouter } from "@tanstack/react-router";

import Loader from "./components/loader";
import NotFound from "./components/not-found";
import RouteError from "./components/route-error";
import { isRetryable } from "./lib/errors";
import { kioskLink, lockedKiosk } from "./lib/kiosk-lock";
import { isSignedOut } from "./lib/leadership";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  // One client per router, so server renders never share cached data.
  // A 401 on a staff page means the session ended while the page was open:
  // sign in again and come back, rather than leaving a "failed to load" behind.
  // A browser left at a check-in kiosk goes back to it from any other page.
  const onError = (error: Error) => {
    const kiosk = lockedKiosk(error);
    if (kiosk) {
      if (router.state.location.pathname.startsWith("/kiosk")) return;
      void router.navigate({ ...kioskLink(kiosk), replace: true, ignoreBlocker: true });
      return;
    }
    if (!isSignedOut(error)) return;
    const { pathname, href } = router.state.location;
    if (!pathname.startsWith("/staff") && pathname !== "/me" && pathname !== "/signup") return;
    queryClient.clear();
    void router.navigate({ to: "/login", search: { to: href }, ignoreBlocker: true });
  };
  const queryClient = new QueryClient({
    queryCache: new QueryCache({ onError }),
    mutationCache: new MutationCache({ onError }),
    defaultOptions: {
      // Retry what may pass on its own (network, 5xx), but show a 403 or 404 at once.
      queries: { retry: (failures, error) => failures < 2 && isRetryable(error) },
      // A failed write is reported to the person, who decides whether to send it again.
      mutations: { retry: false },
    },
  });

  const router = createTanStackRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    context: { queryClient },
    defaultPendingComponent: () => <Loader />,
    defaultNotFoundComponent: NotFound,
    defaultErrorComponent: RouteError,
    Wrap: ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });

  return router;
};

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
