import type { Role } from "@it3k/auth/permissions";
import type { FileAccess } from "@it3k/db/file-access";
import { IMAGE_WIDTHS, type VariantWidth } from "@it3k/db/image-variants";
import type { ClientRequestOptions, InferResponseType } from "hono/client";
import type { FileRoutes } from "../../../server/src/routes/files";
import { ENV } from "../env.public";
import { hc } from "./api-client";
import { toApiError } from "./leadership";

type Client = ReturnType<typeof hc<FileRoutes>>;
export type FilePage = InferResponseType<Client["index"]["$get"], 200>;
export type LibraryFile = FilePage["items"][number];
/** Who besides the owner may open a file; see packages/db/src/file-access.ts. */
export type FileAccessSettings = { access: FileAccess; allowRoles: Role[] };
/** Anyone's link, signed in or not. Only works while the file is public. */
export function publicFileUrl(id: string) {
  return `${ENV.VITE_SERVER_URL}/api/files/public/${encodeURIComponent(id)}`;
}
/**
 * The signed-in link: opens any file the viewer may read, public or private
 * (a student card for its owner and the staff reviewing it). It sends the API
 * cookie, so use it only inside the app, never in emails or public pages.
 */
export function fileContentUrl(id: string) {
  return `${ENV.VITE_SERVER_URL}/api/files/${encodeURIComponent(id)}/content`;
}
/** The link that fits the file: its public one, or the signed-in one when private. */
export function fileUrl(file: { id: string; access: FileAccess }) {
  return file.access === "public" ? publicFileUrl(file.id) : fileContentUrl(file.id);
}
/** A file link of this API with nothing after it, public or signed-in. */
const isFileLink = (src: string) =>
  src.startsWith(`${ENV.VITE_SERVER_URL}/api/files/`) &&
  /^\/(public\/[^/?#]+|[^/?#]+\/content)$/.test(
    src.slice(`${ENV.VITE_SERVER_URL}/api/files`.length),
  );
/**
 * `src` at one of the widths the API resizes uploads to. Pictures from
 * elsewhere (a Google photo, a pasted link) have no sizes and stay as they are.
 */
export function imageAt(src: string, width: VariantWidth): string;
export function imageAt(src: string | null | undefined, width: VariantWidth): string | undefined;
export function imageAt(src: string | null | undefined, width: VariantWidth) {
  return src && isFileLink(src) ? `${src}?w=${width}` : (src ?? undefined);
}
/**
 * An account's picture at `width`, or undefined (so its initials show) unless
 * it is an upload here or a Google photo: any other host would learn who
 * opened the page.
 */
export function avatarAt(src: string | null | undefined, width: VariantWidth) {
  if (!src) return undefined;
  if (isFileLink(src)) return imageAt(src, width);
  const host = URL.canParse(src) ? new URL(src) : null;
  return host?.protocol === "https:" && host.hostname.endsWith(".googleusercontent.com")
    ? src
    : undefined;
}

/** Whether `src` is an upload anyone may open. */
export const isPublicFileLink = (src: string) =>
  isFileLink(src) && src.startsWith(`${ENV.VITE_SERVER_URL}/api/files/public/`);

/** Every width of an uploaded picture for `srcSet`, or undefined for other links. */
export function imageSrcSet(src: string) {
  if (!isFileLink(src)) return undefined;
  return IMAGE_WIDTHS.map((width) => `${imageAt(src, width)} ${width}w`).join(", ");
}
export function fileSize(bytes: number) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}
export function createFilesApi(baseUrl: string, fetchImpl?: ClientRequestOptions["fetch"]) {
  const client = hc<FileRoutes>(`${baseUrl}/api/files`, {
    fetch: fetchImpl,
    init: { credentials: "include" },
  });
  return {
    async list(params: {
      userId: string;
      q?: string;
      images?: boolean;
      /** Only files with this access, e.g. public ones for content anyone may see. */
      access?: FileAccess;
      page?: number;
    }) {
      const res = await client.index.$get({
        query: {
          userId: params.userId,
          page: String(params.page ?? 1),
          ...(params.q ? { q: params.q } : {}),
          ...(params.images ? { images: "true" } : {}),
          ...(params.access ? { access: params.access } : {}),
        },
      });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async remove(id: string, userId: string) {
      const res = await client[":id"].$delete({ param: { id }, query: { userId } });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async setAccess(id: string, userId: string, settings: FileAccessSettings) {
      const res = await client[":id"].$patch({ param: { id }, query: { userId }, json: settings });
      if (!res.ok) throw await toApiError(res);
      return res.json();
    },
    async upload(
      file: File,
      options: {
        userId: string;
        signal: AbortSignal;
        onProgress: (value: number) => void;
        /** Defaults to public, like every file before private files existed. */
        access?: FileAccess;
        allowRoles?: Role[];
      },
    ) {
      if (options.signal.aborted) throw new DOMException("Upload cancelled", "AbortError");
      const { userId } = options;
      // Known before the request: compensation also works if its response is lost.
      const requestId = crypto.randomUUID();
      try {
        const reservation = await client.uploads.$post({
          json: {
            userId,
            requestId,
            name: file.name,
            size: file.size,
            contentType: file.type || "application/octet-stream",
            ...(options.access ? { access: options.access } : {}),
            ...(options.allowRoles?.length ? { allowRoles: options.allowRoles } : {}),
          },
        });
        if (!reservation.ok) throw await toApiError(reservation);
        const { id } = await reservation.json();
        const response = await new Promise<Response>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          const abort = () => {
            xhr.abort();
            reject(new DOMException("Upload cancelled", "AbortError"));
          };
          if (options.signal.aborted) {
            abort();
            return;
          }
          xhr.open(
            "PUT",
            `${baseUrl}/api/files/${encodeURIComponent(id)}/content?${new URLSearchParams({ userId })}`,
          );
          xhr.withCredentials = true;
          xhr.setRequestHeader("Content-Type", "application/octet-stream");
          options.signal.addEventListener("abort", abort, { once: true });
          xhr.upload.onprogress = (event) =>
            options.onProgress(event.lengthComputable ? (event.loaded / event.total) * 100 : 0);
          xhr.onload = () => resolve(new Response(xhr.responseText, { status: xhr.status }));
          xhr.onerror = () => reject(new Error("เชื่อมต่อระบบอัปโหลดไม่สำเร็จ"));
          xhr.onabort = () => reject(new DOMException("Upload cancelled", "AbortError"));
          xhr.onloadend = () => options.signal.removeEventListener("abort", abort);
          xhr.send(file);
        });
        if (!response.ok) throw await toApiError(response);
        options.onProgress(100);
        return { id };
      } catch (error) {
        // Cancellation fences running writers too. If this request cannot
        // reach the API, the owner can cancel the reservation in the library.
        await client.uploads[":requestId"]
          .$delete({ param: { requestId }, query: { userId } })
          .catch(() => undefined);
        throw error;
      }
    },
  };
}
export type FilesApi = ReturnType<typeof createFilesApi>;
export const filesApi = createFilesApi(ENV.VITE_SERVER_URL);
