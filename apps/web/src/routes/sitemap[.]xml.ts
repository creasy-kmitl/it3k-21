import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { readSitemapPages, sitemapEntries, sitemapXml } = await import("@/lib/sitemap");
        const { readOpenPages } = await import("@/lib/page-switches");
        const [pages, open] = await Promise.all([readSitemapPages(), readOpenPages()]);
        // A short list would tell crawlers the other pages are gone; an error makes them retry.
        if (!pages || !open) {
          return new Response("Sitemap unavailable", {
            status: 503,
            headers: { "Retry-After": "300" },
          });
        }
        return new Response(sitemapXml(new URL(request.url).origin, sitemapEntries(pages, open)), {
          headers: {
            "Content-Type": "application/xml; charset=utf-8",
            "Cache-Control": "public, max-age=600",
          },
        });
      },
    },
  },
});
