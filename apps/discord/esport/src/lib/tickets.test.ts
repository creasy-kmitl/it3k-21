import { expect, test } from "bun:test";

import { createBotStore } from "./store";
import { TICKET_COOLDOWN_MS, createTickets } from "./tickets";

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
  return { press, clock, open, made: () => made };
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
