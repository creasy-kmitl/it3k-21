// Caches public GET answers at the Cloudflare edge for a few seconds, so a
// crowd watching the live board costs one database read per page per few
// seconds instead of one per viewer. Keyed by the path and the query
// parameters the route reads, so a made-up parameter opens no new entry.
//
// Only for routes that answer the same to everyone: a cached answer is served
// without running the route, so it must never depend on who is asking.
import type { Context, MiddlewareHandler } from "hono";

/** The part of the Workers Cache API this uses. */
export type EdgeCacheStore = {
  match(request: Request): Promise<Response | undefined>;
  put(request: Request, response: Response): Promise<void>;
};

/** `caches.default` on Workers; undefined under Bun and in tests, which then skip caching. */
function defaultStore(): EdgeCacheStore | undefined {
  const global = globalThis as { caches?: { default?: EdgeCacheStore } };
  return global.caches?.default;
}

export const EDGE_CACHE_SECONDS = 5;

type GetStore = () => EdgeCacheStore | undefined;

async function save(c: Context, store: EdgeCacheStore, key: Request, answer: Response) {
  const saving = store.put(key, answer).catch(() => {
    // A failed save only costs the next viewer a database read.
  });
  try {
    c.executionCtx.waitUntil(saving);
  } catch {
    // No execution context (tests, Bun): wait here instead.
    await saving;
  }
}

/** `params` are the query parameters the routes read; any other is left out of the key. */
export function edgeCache(
  options: { seconds?: number; params?: readonly string[]; store?: GetStore } = {},
): MiddlewareHandler {
  const seconds = options.seconds ?? EDGE_CACHE_SECONDS;
  const params = [...(options.params ?? [])].sort();
  const getStore = options.store ?? defaultStore;
  const cacheControl = `public, max-age=${seconds}`;

  return async (c, next) => {
    if (c.req.method !== "GET") return next();
    const store = getStore();
    const asked = new URL(c.req.url);
    const url = new URL(asked.pathname, asked);
    for (const name of params) {
      for (const value of asked.searchParams.getAll(name)) url.searchParams.append(name, value);
    }
    const key = new Request(url, { method: "GET" });

    if (store) {
      const hit = await store.match(key);
      if (hit) return new Response(hit.body, hit);
    }

    await next();
    if (c.res.status !== 200) return;
    c.res.headers.set("Cache-Control", cacheControl);
    if (store) await save(c, store, key, c.res.clone());
  };
}

/**
 * What `load` reads, kept at the edge under `name`. For data several answers
 * are cut from, so that no filter or search someone makes up reads it again.
 */
export async function edgeCached<T>(
  c: Context,
  name: string,
  load: () => Promise<T>,
  getStore: GetStore = defaultStore,
): Promise<T> {
  const store = getStore();
  if (!store) return load();
  // No route answers under this path, so the entry is never served by itself.
  const key = new Request(new URL(`/_edge/${name}`, c.req.url));
  const hit = await store.match(key);
  if (hit) return (await hit.json()) as T;
  const loaded = await load();
  await save(
    c,
    store,
    key,
    Response.json(loaded, {
      headers: { "Cache-Control": `public, max-age=${EDGE_CACHE_SECONDS}` },
    }),
  );
  return loaded;
}
