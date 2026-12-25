import { SHORT_LINK_PATH } from "@it3k/db/short-link-rules";
import handler from "@tanstack/react-start/server-entry";
import { createAxiomDrain } from "evlog/axiom";
import { initWorkersLogger, withEvlog } from "evlog/workers";

import { denyFraming } from "./lib/frame-headers";
import { setBindings } from "./lib/server-binding";
import { answerShortLink } from "./lib/short-link-proxy";

/** Bindings this worker uses itself; see alchemy.run.ts. */
type WebEnv = {
  /** The API worker, which answers short links. */
  SERVER: { fetch: (request: Request) => Promise<Response> };
  /** The site's static files; Alchemy adds it to every worker that has some. */
  ASSETS: { fetch: (request: Request) => Promise<Response> };
};

// Stages share a dataset per tier, so the stage name is what separates
// `staging` from `pr-42` in Axiom. Inlined at build time by alchemy.run.ts.
initWorkersLogger({
  env: { service: "it3k-web", environment: import.meta.env.VITE_DEPLOY_ENV },
});

export default withEvlog<WebEnv>(
  async (request, env, _ctx, log) => {
    // Link previews and the sitemap ask the API from the server. `vp dev` on
    // its own runs outside the Workers runtime, with no env at all.
    setBindings(env);
    // Short links are served on this host but answered by the API.
    if (new URL(request.url).pathname.startsWith(SHORT_LINK_PATH)) {
      const answer = await answerShortLink(
        request,
        (forwarded) => env.SERVER.fetch(forwarded),
        async (page) => handler.fetch(page),
        (error) => log.error(error instanceof Error ? error : String(error)),
      );
      return denyFraming(answer);
    }
    return denyFraming(await handler.fetch(request));
  },
  {
    drain: process.env.AXIOM_API_KEY && process.env.AXIOM_DATASET ? createAxiomDrain() : undefined,
  },
);
