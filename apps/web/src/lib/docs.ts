/** The user guide (apps/docs) of the same stage; the local docs dev server otherwise. */
const docsUrl = (import.meta.env.VITE_DOCS_URL ?? "http://localhost:3004").replace(/\/$/, "");

/** A page of the guide, by its path under `/docs`. */
export const docsPage = (path = "") => `${docsUrl}/docs${path}`;

/** The staff section of the guide, where the staff sidebar's link goes. */
export const staffGuideUrl = docsPage("/staff/overview");
