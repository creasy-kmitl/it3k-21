/**
 * Who may open an uploaded file.
 *
 * - `public`: anyone with its link, signed in or not (`/api/files/public/:id`).
 * - `private`: its owner, accounts holding one of the file's `allowRoles`, and
 *   whoever a file grant in apps/server `src/policies/files.ts` lets read it
 *   because of where the file is used (a student card: the staff who review
 *   that registration).
 */
export const FILE_ACCESS = ["public", "private"] as const;
export type FileAccess = (typeof FILE_ACCESS)[number];
