// This worker's bindings (see alchemy.run.ts), for code that runs in its
// server render: the API worker, and this worker's own static files.
// server.ts hands them over on each request; they are the same objects for
// every request in an isolate. Without them (`vp dev` on its own, or tests),
// calls go out over the network instead.

type ServiceBinding = { fetch: (request: Request) => Promise<Response> };

let server: ServiceBinding | null = null;
let assets: ServiceBinding | null = null;

export function setBindings(next: { SERVER?: ServiceBinding; ASSETS?: ServiceBinding } = {}) {
  server = next.SERVER ?? null;
  assets = next.ASSETS ?? null;
}

const fetchThrough = (binding: ServiceBinding | null, url: string, init?: RequestInit) =>
  binding ? binding.fetch(new Request(url, init)) : fetch(url, init);

/** Fetches an API URL, straight through the binding when there is one. */
export const fetchServer = (url: string, init?: RequestInit) => fetchThrough(server, url, init);

/** Fetches one of this site's own static files. `url` is absolute. */
export const fetchAsset = (url: string, init?: RequestInit) => fetchThrough(assets, url, init);
