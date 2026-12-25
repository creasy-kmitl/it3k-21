import { expect, test } from "bun:test";

import { onlyGuild } from "./guild";

test("only this guild's interactions and events get through", async () => {
  const passes = async (payload: unknown) => {
    let ran = false;
    await onlyGuild("ours")(payload, null, async () => {
      ran = true;
    });
    return ran;
  };
  expect(await passes({ guildId: "ours" })).toBe(true);
  // Gateway events arrive as a list: a message, or a member with its guild.
  expect(await passes([{ guildId: "ours" }])).toBe(true);
  expect(await passes([{ guild: { id: "ours" } }])).toBe(true);
  expect(await passes({ guildId: "other" })).toBe(false);
  expect(await passes([{ guild: { id: "other" } }])).toBe(false);
  // A direct message has no guild.
  expect(await passes({ guildId: null })).toBe(false);
  expect(await passes([])).toBe(false);
});
