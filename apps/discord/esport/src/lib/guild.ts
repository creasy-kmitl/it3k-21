// The bot serves one guild. Another one that adds it must get nothing: what it
// answers comes from this event's accounts, and its stored channel and role
// ids belong to this guild only.
type FromGuild = { guildId?: string | null; guild?: { id: string } | null };

/** The guild an interaction or a gateway event came from; null for a direct message. */
export function guildIdOf(payload: unknown): string | null {
  const [first] = Array.isArray(payload) ? payload : [payload];
  const from = first as FromGuild | null | undefined;
  return from?.guildId ?? from?.guild?.id ?? null;
}

/** A discordx guard that passes on only what `guildId` sent. */
export const onlyGuild =
  (guildId: string) => async (payload: unknown, _client: unknown, next: () => Promise<unknown>) => {
    if (guildIdOf(payload) === guildId) await next();
  };
