// Must stay the first import: loads and validates .env against .env.schema
// before anything reads ENV.
import "varlock/auto-load";

import { dirname, importx } from "@discordx/importer";
import { Events, IntentsBitField } from "discord.js";
import { Client } from "discordx";

import { ENV } from "./env";
import { fetchMember } from "./lib/api";
import { currentEndpoint, currentMode, store } from "./lib/context";
import { onlyGuild } from "./lib/guild";
import { roleStoreKey } from "./lib/layout";
import { MODE_LABEL } from "./lib/mode";
import { reasonOf, respondError } from "./lib/replies";
import { sweepRoles } from "./lib/role-sweep";

export const bot = new Client({
  intents: [
    IntentsBitField.Flags.Guilds,
    // Privileged (turn on "Server Members Intent" in the Developer Portal):
    // the welcome module needs guildMemberAdd.
    IntentsBitField.Flags.GuildMembers,
    // Who posted where, for the honeypot. Message content is never needed.
    IntentsBitField.Flags.GuildMessages,
  ],
  // One guild: register there so commands appear at once.
  botGuilds: [ENV.DISCORD_GUILD_ID],
  // Runs before every command, button and event handler.
  guards: [onlyGuild(ENV.DISCORD_GUILD_ID)],
});

const SWEEP_EVERY_MS = 15 * 60 * 1000;

/** Takes back roles it3k no longer gives, now and then every SWEEP_EVERY_MS. */
async function keepRolesCurrent() {
  try {
    const guild = await bot.guilds.fetch(ENV.DISCORD_GUILD_ID);
    const members = await guild.members.fetch();
    // One endpoint for the whole round, even if someone runs /mode meanwhile.
    const endpoint = currentEndpoint();
    const result = await sweepRoles(
      members
        .filter((member) => !member.user.bot)
        .map((member) => ({
          id: member.id,
          roleIds: () => new Set(member.roles.cache.keys()),
          removeRoles: (roleIds: string[]) =>
            member.roles.remove(roleIds, "ไม่มีสิทธิ์นี้ในระบบ IT3K แล้ว"),
        })),
      (memberId) => fetchMember(endpoint, memberId),
      (key) => store().getId(roleStoreKey(key)),
    );
    if (result.status === "stopped") {
      console.warn(
        `[esport-bot] role check stopped: ${result.unlinked} of ${result.checked} members are not in it3k ${MODE_LABEL[currentMode()]}; is /mode right?`,
      );
    }
    if (result.status === "done") {
      for (const { memberId, roleIds, error } of result.removals) {
        const what = `roles ${roleIds.join(", ")} from ${memberId}`;
        if (error) console.warn(`[esport-bot] could not remove ${what}: ${error}`);
        else console.log(`[esport-bot] removed ${what}`);
      }
    }
  } catch (error) {
    console.warn(`[esport-bot] role check failed: ${reasonOf(error)}`);
  } finally {
    // After the round, so two never overlap.
    setTimeout(() => void keepRolesCurrent(), SWEEP_EVERY_MS);
  }
}

bot.once(Events.ClientReady, async () => {
  await bot.initApplicationCommands();
  if (store().initDone()) {
    // /init is not imported once it has run; drop any copy Discord still holds.
    const guild = await bot.guilds.fetch(ENV.DISCORD_GUILD_ID);
    const commands = await guild.commands.fetch();
    await Promise.all(commands.filter((c) => c.name === "init").map((c) => c.delete()));
  }
  const others = bot.guilds.cache.filter((guild) => guild.id !== ENV.DISCORD_GUILD_ID);
  if (others.size > 0) {
    const names = others.map((guild) => `${guild.name} (${guild.id})`).join(", ");
    console.warn(`[esport-bot] ignoring other servers it was added to: ${names}`);
  }
  console.log(`[esport-bot] ready as ${bot.user?.tag}, mode ${MODE_LABEL[currentMode()]}`);
  void keepRolesCurrent();
});

bot.on(Events.InteractionCreate, async (interaction) => {
  try {
    await bot.executeInteraction(interaction);
  } catch (error) {
    console.error("[esport-bot] interaction failed", error);
    // Without an answer Discord shows "the application did not respond".
    if (interaction.isRepliable()) await respondError(interaction, error);
  }
});

// /init is offered only until it has set the guild up.
if (!store().initDone()) await import("./setup/init");
// Every module (src/modules/<name>/*.ts) registers its commands, buttons and
// events by being imported; adding a folder there is all a new one needs.
await importx(`${dirname(import.meta.url)}/modules/**/*.{ts,js}`);
await bot.login(ENV.DISCORD_BOT_TOKEN);
