import { createFileRoute } from "@tanstack/react-router";

// The pictures link previews show, drawn from the page's data when a chat app
// or search engine asks. Their addresses come from lib/og.ts.
export const Route = createFileRoute("/og/$")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { answerPreviewImage } = await import("@/lib/og-image");
        return answerPreviewImage(request);
      },
    },
  },
});
