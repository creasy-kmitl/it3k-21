import { createFileRoute } from "@tanstack/react-router";

import { robotsTxt } from "@/lib/deploy-stage";

// Served per stage, so the guide of staging and previews never reaches a search index.
export const Route = createFileRoute("/robots.txt")({
  server: {
    handlers: {
      GET: () =>
        new Response(robotsTxt, { headers: { "Content-Type": "text/plain; charset=utf-8" } }),
    },
  },
});
