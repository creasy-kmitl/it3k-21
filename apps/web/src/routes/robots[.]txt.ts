import { createFileRoute } from "@tanstack/react-router";

import { robotsTxt } from "@/lib/deploy-stage";

// Served per stage, so staging and previews never reach a search index.
export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: ({ request }) =>
        new Response(robotsTxt(new URL(request.url).origin), {
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        }),
    },
  },
});
