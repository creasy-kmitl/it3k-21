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

export function createTickets(ids: () => Ids, now: () => number = Date.now) {
  // Taken before anything is awaited, so two quick presses make one ticket.
  const opening = new Set<string>();

  return {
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
