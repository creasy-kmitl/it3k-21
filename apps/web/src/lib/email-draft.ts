import { type RichTextDoc, richTextDocSchema } from "@it3k/db/rich-text";

// An email being written, kept in this tab so a reload or another page does not
// lose it. It can hold names and addresses, so it is not kept after the tab closes.
const PREFIX = "it3k:email-draft:";
const key = (userId: string) => PREFIX + userId;

export type EmailDraft<Audience> = { subject: string; content: RichTextDoc; audience: Audience };

/** The caller's draft; anything missing or malformed is as if there were none. */
export function readEmailDraft<Audience extends object>(
  userId: string,
  empty: Audience,
): EmailDraft<Audience> | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key(userId)) ?? "null");
    if (typeof saved?.subject !== "string") return null;
    const content = richTextDocSchema.safeParse(saved.content);
    if (!content.success) return null;
    return {
      subject: saved.subject,
      content: content.data,
      audience: { ...empty, ...saved.audience },
    };
  } catch {
    return null;
  }
}

/** Saves the draft, or forgets it when given null. */
export function writeEmailDraft(userId: string, draft: EmailDraft<object> | null) {
  try {
    if (draft) sessionStorage.setItem(key(userId), JSON.stringify(draft));
    else sessionStorage.removeItem(key(userId));
  } catch {
    // Storage is full or blocked: writing goes on, only without a saved draft.
  }
}

/** Forgets every draft in this tab, except the one of `keepUserId` when given. */
export function dropEmailDrafts(keepUserId?: string) {
  try {
    const kept = keepUserId && key(keepUserId);
    for (const name of Object.keys(sessionStorage)) {
      if (name.startsWith(PREFIX) && name !== kept) sessionStorage.removeItem(name);
    }
  } catch {
    // Storage is blocked, or this is the server: there are no drafts.
  }
}
