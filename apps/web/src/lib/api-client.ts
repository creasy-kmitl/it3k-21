import { hc as honoClient } from "hono/client";

/** One path segment of an API address. `.` and `..` have no encoded form that a URL keeps. */
export function pathSegment(value: string): string {
  if (value === "." || value === "..") throw new Error("Invalid id in an API path");
  return encodeURIComponent(value);
}

function encodeParam(args: unknown[]): unknown[] {
  const [input, ...rest] = args;
  if (typeof input !== "object" || input === null || !("param" in input) || !input.param) {
    return args;
  }
  const param = Object.fromEntries(
    Object.entries(input.param).map(([key, value]) => [key, value && pathSegment(String(value))]),
  );
  return [{ ...input, param }, ...rest];
}

function encoding<T extends object>(client: T): T {
  return new Proxy(client, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key);
      return typeof value === "function" ? encoding(value) : value;
    },
    apply(target, self, args) {
      return Reflect.apply(target as (...a: unknown[]) => unknown, self, encodeParam(args));
    },
  });
}

/**
 * Hono's `hc`, with every `param` encoded. Hono puts them in the path as they
 * are, so an id from the page's address such as `../../files/x` would reach
 * another route. Every API client uses this one.
 */
export const hc = ((...args: Parameters<typeof honoClient>) =>
  encoding(honoClient(...args) as object)) as typeof honoClient;
