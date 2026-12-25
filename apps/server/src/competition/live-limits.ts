// How many live connections a room takes. A viewer turned away keeps reading
// the page every few seconds, as the web app does without a connection.

/** Below the 32,768 a Durable Object holds, so a full room still broadcasts. */
export const ROOM_SOCKETS = 10_000;
/** Campus Wi-Fi puts hundreds of people behind one address. */
export const ADDRESS_SOCKETS = 500;

/** Names who connects. IPv6 users hold a whole /64, so theirs is cut to it. */
export function addressTag(address: string | null) {
  if (!address) return "unknown";
  if (!address.includes(":")) return address;
  const [head = "", tail = ""] = address.toLowerCase().split("::");
  const groups = head.split(":").filter(Boolean);
  if (address.includes("::")) {
    const after = tail.split(":").filter(Boolean);
    while (groups.length + after.length < 8) groups.push("0");
    groups.push(...after);
  }
  return groups
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ""))
    .join(":");
}

export const mayJoin = (sockets: { room: number; address: number }) =>
  sockets.room < ROOM_SOCKETS && sockets.address < ADDRESS_SOCKETS;
