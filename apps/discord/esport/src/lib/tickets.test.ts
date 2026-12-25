import { expect, test } from "bun:test";

import { createBotStore } from "./store";
import { TICKET_COOLDOWN_MS, createTickets, leaveTickets } from "./tickets";

function setup() {
  const store = createBotStore(":memory:", "dev");
  const clock = { now: 1_000_000_000 };
  const open = new Set<string>();
  let made = 0;
  const tickets = createTickets(
    () => store,
    () => clock.now,
  );
  const press = (scope = "general", userId = "u1") =>
    tickets.open(scope, userId, {
      isOpen: async (id) => open.has(id),
      create: async () => {
        await Promise.resolve();
        const id = `thread-${++made}`;
        open.add(id);
        return id;
      },
    });
  return { press, tickets, clock, open, made: () => made };
}

test("pressing twice at once makes one ticket", async () => {
  const { press, made } = setup();
  const answers = await Promise.all([press(), press(), press("rov")]);
  expect(answers.map((answer) => answer.kind)).toEqual(["created", "busy", "busy"]);
  expect(made()).toBe(1);
});

test("an open ticket is pointed to, however long ago it was made", async () => {
  const { press, clock } = setup();
  await press();
  clock.now += 10 * TICKET_COOLDOWN_MS;
  expect(await press()).toEqual({ kind: "open", threadId: "thread-1" });
});

test("closing and opening again waits, on every button", async () => {
  const { press, clock, open } = setup();
  await press();
  open.clear();
  expect(await press()).toEqual({ kind: "wait", minutes: 10 });
  expect((await press("rov")).kind).toBe("wait");
  expect((await press("general", "u2")).kind).toBe("created");
  clock.now += TICKET_COOLDOWN_MS;
  expect(await press()).toEqual({ kind: "created", threadId: "thread-3" });
});

test("a ticket Discord refused to make may be tried again at once", async () => {
  const tickets = createTickets(() => createBotStore(":memory:", "dev"));
  const failing = {
    isOpen: async () => false,
    create: () => Promise.reject(new Error("Missing Access")),
  };
  expect(tickets.open("general", "u1", failing)).rejects.toThrow("Missing Access");
  await Promise.resolve();
  expect((await tickets.open("general", "u1", { ...failing, create: async () => "t" })).kind).toBe(
    "created",
  );
});

test("someone who left staff is taken out of every ticket but their own", async () => {
  const log: string[] = [];
  const thread = (id: string, members: string[], archived = false, broken = false) => ({
    id,
    archived,
    hasMember: async (userId: string) => members.includes(userId),
    setArchived: async (value: boolean) => log.push(`${id} archived ${value}`),
    removeMember: async (userId: string) => {
      if (broken) throw new Error("Missing Access");
      log.push(`${id} removed ${userId}`);
    },
  });
  const failed = await leaveTickets(
    [
      thread("own", ["ex", "helper"]),
      thread("broken", ["ex"], true, true),
      thread("open", ["ex", "other"]),
      thread("closed", ["ex", "other"], true),
      thread("not-in", ["other"], true),
    ],
    "ex",
    (id) => id === "own",
  );
  expect(failed).toEqual(["broken"]);
  // A closed ticket is opened only for the removal, and closed again even if it fails.
  expect(log).toEqual([
    "broken archived false",
    "broken archived true",
    "open removed ex",
    "closed archived false",
    "closed removed ex",
    "closed archived true",
  ]);
});

test("knows the ticket someone opened, whichever button it came from", async () => {
  const { press, tickets } = setup();
  await press("rov");
  expect(tickets.isOwn(["general", "rov"], "u1", "thread-1")).toBe(true);
  expect(tickets.isOwn(["general", "rov"], "u2", "thread-1")).toBe(false);
});
