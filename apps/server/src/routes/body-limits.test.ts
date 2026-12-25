import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Hono } from "hono";

import { createTestContext } from "../testing";

/** More than the largest body any JSON route takes. */
const TOO_BIG = 2 * 1024 * 1024;

const sources = readdirSync(import.meta.dir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map(({ name }) => {
    const files = readdirSync(join(import.meta.dir, name)).filter(
      (file) => file.endsWith(".ts") && !file.endsWith(".test.ts"),
    );
    const text = files.map((file) => readFileSync(join(import.meta.dir, name, file), "utf8"));
    return { name, text: text.join("\n") };
  });

/** Route folders that read a JSON body; files/ also takes uploads, which have their own limit. */
const readsJson = sources
  .filter(({ name, text }) => name !== "files" && /validate\("json"|c\.req\.json\(/.test(text))
  .map(({ name }) => name);

describe("JSON bodies are bounded", () => {
  test("finds the routes to check", () => {
    expect(readsJson.length).toBeGreaterThan(20);
  });

  test.each(readsJson)("%s", async (name) => {
    const t = createTestContext();
    await t.seedUser("admin", { role: "admin" });
    const module: Record<string, unknown> = await import(`./${name}`);
    const factories = Object.entries(module).filter(([key]) => /^create\w+Routes$/.test(key));
    expect(factories.length).toBeGreaterThan(0);
    const statuses = await Promise.all(
      factories.map(async ([, create]) => {
        const app = (create as (deps: unknown) => Hono)({
          ...t.deps,
          webOrigin: "https://it3k.test",
        });
        const res = await app.request(
          "/any",
          t.as("admin", { method: "POST", json: { filler: "x".repeat(TOO_BIG) } }),
        );
        return res.status;
      }),
    );
    expect(statuses).toContain(413);
  });
});
