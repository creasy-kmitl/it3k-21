// Who has a ticket open and when they last opened one, by Discord user id: a
// username can change, and a thread's name with it.
import type { BotStore } from "./store";

/** Between two tickets of one member, whichever button they press. */
export const TICKET_COOLDOWN_MS = 10 * 60 * 1000;

const threadKey = (scope: string, userId: string) => `ticket:${scope}:${userId}`;
const lastKey = (userId: string) => `ticket-last:${userId}`;

type Ids = Pick<BotStore, "getId" | "setId" | "deleteId">;

export type TicketAnswer =
  | { kind: "open"; threadId: string }
  /** Another press is still being answered. */
  | { kind: "busy" }
  | { kind: "wait"; minutes: number }
  | { kind: "created"; threadId: string };

/** A ticket thread, as far as taking someone out of it goes. */
export type TicketThread = {
  id: string;
  archived: boolean;
  hasMember: (userId: string) => Promise<boolean>;
  setArchived: (archived: boolean) => Promise<unknown>;
  removeMember: (userId: string) => Promise<unknown>;
};

/**
 * Takes someone who is no longer staff out of every ticket but their own.
 * Being mentioned as staff made them a member of each thread, which outlives
 * the role. One thread that fails does not keep them in the others; the ids of
 * those are returned.
 */
export async function leaveTickets(
  threads: Iterable<TicketThread>,
  userId: string,
  isOwn: (threadId: string) => boolean,
) {
  const failed: string[] = [];
  for (const thread of threads) {
    if (isOwn(thread.id)) continue;
    try {
      if (!(await thread.hasMember(userId))) continue;
      // Discord changes the members of an open thread only.
      if (thread.archived) await thread.setArchived(false);
      try {
        await thread.removeMember(userId);
      } finally {
        if (thread.archived) await thread.setArchived(true);
      }
    } catch {
      failed.push(thread.id);
    }
  }
  return failed;
}

export function createTickets(ids: () => Ids, now: () => number = Date.now) {
  // Taken before anything is awaited, so two quick presses make one ticket.
  const opening = new Set<string>();

  return {
    /** Whether `threadId` is the last ticket `userId` opened with one of `scopes`' buttons. */
    isOwn: (scopes: Iterable<string>, userId: string, threadId: string) =>
      [...scopes].some((scope) => ids().getId(threadKey(scope, userId)) === threadId),

    /** `isOpen` asks Discord about the thread remembered; `create` makes a new one. */
    async open(
      scope: string,
      userId: string,
      discord: { isOpen: (threadId: string) => Promise<boolean>; create: () => Promise<string> },
    ): Promise<TicketAnswer> {
      if (opening.has(userId)) return { kind: "busy" };
      opening.add(userId);
      try {
        const known = ids().getId(threadKey(scope, userId));
        if (known && (await discord.isOpen(known))) return { kind: "open", threadId: known };
        const wait = Number(ids().getId(lastKey(userId)) ?? 0) + TICKET_COOLDOWN_MS - now();
        if (wait > 0) return { kind: "wait", minutes: Math.ceil(wait / 60_000) };
        const threadId = await discord.create();
        ids().setId(threadKey(scope, userId), threadId);
        ids().setId(lastKey(userId), String(now()));
        return { kind: "created", threadId };
      } finally {
        opening.delete(userId);
      }
    },
  };
}
