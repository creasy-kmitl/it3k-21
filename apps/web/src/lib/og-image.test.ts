import { expect, test } from "bun:test";

import { bytesUpTo } from "./og-image";

test("a body is read no further than the limit, whatever its length says", async () => {
  let sent = 0;
  let cancelled = false;
  const endless = new ReadableStream<Uint8Array>({
    pull(controller) {
      sent += 1;
      controller.enqueue(new Uint8Array(1000));
    },
    cancel() {
      cancelled = true;
    },
  });
  expect(await bytesUpTo(new Response(endless), 5000)).toBeNull();
  expect(sent).toBeLessThan(10);
  expect(cancelled).toBe(true);

  const small = await bytesUpTo(new Response(new Uint8Array([1, 2, 3])), 3);
  expect([...(small ?? [])]).toEqual([1, 2, 3]);
  const declared = new Response("x", { headers: { "Content-Length": "9999" } });
  expect(await bytesUpTo(declared, 5)).toBeNull();
});
