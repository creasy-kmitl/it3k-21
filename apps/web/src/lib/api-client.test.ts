import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Hono } from "hono";

import { hc } from "./api-client";

const routes = new Hono()
  .get("/items/:id", (c) => c.json({ id: c.req.param("id") }))
  .get("/items/:id/members/:userId", (c) => c.json(c.req.param()))
  .get("/other/:id", (c) => c.json({ other: true }));

function clientOf() {
  const urls: string[] = [];
  const client = hc<typeof routes>("http://api.test", {
    fetch: (input: RequestInfo | URL) => {
      // A Request resolves `..` the way a browser does.
      const request = new Request(input);
      urls.push(request.url);
      return Promise.resolve(routes.fetch(request));
    },
  });
  return { client, urls };
}

describe("API path parameters", () => {
  test("an id cannot reach another route", async () => {
    const { client, urls } = clientOf();
    const res = await client.items[":id"].$get({ param: { id: "../other/1?x=" } });
    expect(await res.json()).toEqual({ id: "../other/1?x=" });
    expect(urls).toEqual(["http://api.test/items/..%2Fother%2F1%3Fx%3D"]);
  });

  test("ordinary ids and several parameters are unchanged", async () => {
    const { client, urls } = clientOf();
    const id = "3f0c5c0e-3a55-4a1c-9b0e-0f7f0a4b8f11";
    await client.items[":id"].members[":userId"].$get({ param: { id, userId: "u_1-a" } });
    expect(urls).toEqual([`http://api.test/items/${id}/members/u_1-a`]);
    expect(client.items[":id"].$url({ param: { id } }).pathname).toBe(`/items/${id}`);
  });

  test.each([".", ".."])("refuses %s", (id) => {
    const { client } = clientOf();
    expect(() => client.items[":id"].$get({ param: { id } })).toThrow();
  });

  test("no other file builds a client straight from hono", () => {
    const src = join(import.meta.dir, "..");
    const direct = readdirSync(src, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file) && !/lib\/api-client(\.test)?\.ts$/.test(file))
      .filter((file) =>
        /import \{[^}]*(?<!typeof )\bhc\b[^}]*\} from "hono\/client"/.test(
          readFileSync(join(src, file), "utf8"),
        ),
      );
    expect(direct).toEqual([]);
  });
});
