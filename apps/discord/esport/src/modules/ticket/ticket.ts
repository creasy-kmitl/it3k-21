import {
  ActionRowBuilder,
  ButtonBuilder,
  type ButtonInteraction,
  ButtonStyle,
  ChannelType,
  DiscordAPIError,
  MessageFlags,
  PermissionFlagsBits,
  type PrivateThreadChannel,
  RESTJSONErrorCodes,
  ThreadAutoArchiveDuration,
} from "discord.js";
import { type ArgsOf, ButtonComponent, Discord, On } from "discordx";

import { store } from "../../lib/context";
import { TICKET_SCOPES, isTicketScope, roleStoreKey, ticketChannel } from "../../lib/layout";
import { notice, respond } from "../../lib/replies";
import { type TicketThread, createTickets, leaveTickets } from "../../lib/tickets";

const tickets = createTickets(store);

/** Discord caps thread names at 100 characters. */
const ticketName = (username: string) => `ticket-${username}`.slice(0, 100);

const asTicket = (thread: PrivateThreadChannel): TicketThread => ({
  id: thread.id,
  archived: thread.archived ?? false,
  hasMember: async (userId) => {
    try {
      await thread.members.fetch({ member: userId, force: true });
      return true;
    } catch (error) {
      if (error instanceof DiscordAPIError && error.code === RESTJSONErrorCodes.UnknownMember) {
        return false;
      }
      throw error;
    }
  },
  setArchived: (archived) => thread.setArchived(archived, "ถอดคนที่ไม่ใช่ทีมงานแล้ว"),
  removeMember: (userId) => thread.members.remove(userId),
});

@Discord()
export class TicketButtons {
  /** Opens a private thread only the member and staff can see. */
  @ButtonComponent({ id: /^ticket-open:/ })
  async open(interaction: ButtonInteraction) {
    if (!interaction.inCachedGuild()) return;
    const scope = interaction.customId.slice("ticket-open:".length);
    const channel = interaction.channel;
    if (!isTicketScope(scope) || channel?.type !== ChannelType.GuildText) {
      await respond(interaction, "error", {
        title: "ปุ่มนี้ใช้ไม่ได้แล้ว",
        description: "แจ้งทีมงานให้ส่งปุ่ม ticket ใหม่",
      });
      return;
    }
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const name = ticketName(interaction.user.username);
    const answer = await tickets.open(scope, interaction.user.id, {
      isOpen: async (id) => (await channel.threads.fetchActive()).threads.has(id),
      create: async () => {
        const created = await channel.threads.create({
          name,
          type: ChannelType.PrivateThread,
          invitable: false,
          autoArchiveDuration: ThreadAutoArchiveDuration.OneWeek,
          reason: `ticket ของ ${interaction.user.tag}`,
        });
        return created.id;
      },
    });
    if (answer.kind === "open") {
      await respond(interaction, "warning", {
        title: "คุณมี ticket ที่ยังเปิดอยู่",
        description: `คุยต่อได้ที่ <#${answer.threadId}>`,
      });
      return;
    }
    if (answer.kind === "busy" || answer.kind === "wait") {
      await respond(interaction, "warning", {
        title: "ยังเปิด ticket ใหม่ไม่ได้",
        description:
          answer.kind === "busy"
            ? "กำลังเปิด ticket ให้อยู่ รอสักครู่"
            : `เพิ่งเปิด ticket ไป ลองใหม่ในอีก ${answer.minutes} นาที`,
      });
      return;
    }
    const thread = await channel.threads.fetch(answer.threadId);
    if (!thread) throw new Error("Ticket thread vanished");
    await thread.members.add(interaction.user.id);

    const staffRole = store().getId(roleStoreKey("staff"));
    await thread.send({
      content: [
        `${staffRole ? `<@&${staffRole}> ` : ""}<@${interaction.user.id}> เปิด ticket ใหม่`,
        "เล่าปัญหาได้เลย ทีมงานจะเข้ามาตอบในห้องนี้ (เห็นแค่คุณกับทีมงาน)",
      ].join("\n"),
      // Mentioning the staff role adds staff to the private thread.
      allowedMentions: { users: [interaction.user.id], roles: staffRole ? [staffRole] : [] },
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setCustomId(`ticket-close:${interaction.user.id}`)
            .setLabel("ปิด ticket")
            .setEmoji("🔒")
            .setStyle(ButtonStyle.Secondary),
        ),
      ],
    });
    await respond(interaction, "success", {
      title: "เปิด ticket แล้ว",
      description: `ไปที่ <#${thread.id}>`,
    });
  }

  /** Losing the staff role, however it went, also ends access to other people's tickets. */
  @On({ event: "guildMemberUpdate" })
  async staffLeft([before, after]: ArgsOf<"guildMemberUpdate">) {
    const staffRole = store().getId(roleStoreKey("staff"));
    if (!staffRole || !before.roles.cache.has(staffRole) || after.roles.cache.has(staffRole)) {
      return;
    }
    for (const scope of TICKET_SCOPES) {
      const channelId = store().getId(ticketChannel(scope));
      const channel = channelId ? await after.guild.channels.fetch(channelId) : null;
      if (channel?.type !== ChannelType.GuildText) continue;
      const active = await channel.threads.fetchActive();
      const archived = await channel.threads.fetchArchived({ type: "private", fetchAll: true });
      const threads = [...active.threads.values(), ...archived.threads.values()]
        .filter((thread) => thread.type === ChannelType.PrivateThread)
        .map((thread) => asTicket(thread as PrivateThreadChannel));
      const failed = await leaveTickets(threads, after.id, (threadId) =>
        tickets.isOwn(TICKET_SCOPES, after.id, threadId),
      );
      if (failed.length > 0) {
        console.warn(`[esport-bot] ${after.id} is still in tickets ${failed.join(", ")}`);
      }
    }
  }

  /** Locks and archives the ticket; the member who opened it or staff may. */
  @ButtonComponent({ id: /^ticket-close:/ })
  async close(interaction: ButtonInteraction) {
    if (!interaction.inCachedGuild()) return;
    const thread = interaction.channel;
    if (!thread?.isThread()) return;
    const openerId = interaction.customId.slice("ticket-close:".length);
    const staffRole = store().getId(roleStoreKey("staff"));
    const isStaff =
      (staffRole !== undefined && interaction.member.roles.cache.has(staffRole)) ||
      interaction.member.permissions.has(PermissionFlagsBits.ManageThreads);
    if (interaction.user.id !== openerId && !isStaff) {
      await respond(interaction, "error", {
        title: "ปิด ticket ไม่ได้",
        description: "ปิดได้เฉพาะคนที่เปิด ticket หรือทีมงาน",
      });
      return;
    }
    await interaction.reply({
      embeds: [
        notice("info", {
          title: "🔒 ปิด ticket แล้ว",
          description: `ปิดโดย <@${interaction.user.id}>`,
        }),
      ],
      allowedMentions: { parse: [] },
    });
    await thread.setLocked(true);
    await thread.setArchived(true);
  }
}
