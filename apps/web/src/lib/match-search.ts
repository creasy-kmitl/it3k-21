import { MATCH_STATUSES } from "@it3k/db/competition-rules";
import { z } from "zod";

import { optional } from "@/lib/list-search";

/** The match page's view and filters, kept in its URL. */
export const matchSearchSchema = z.object({
  view: optional(z.enum(["bracket", "list", "groups"])),
  sport: optional(z.string().max(64)),
  division: optional(z.string().max(64)),
  venue: optional(z.string().max(64)),
  status: optional(z.enum(MATCH_STATUSES)),
});
export type MatchSearch = z.output<typeof matchSearchSchema>;

let last: MatchSearch = {};

/** Keeps the match page as it was left, so "back" from a match or its scorer returns to it. */
export function rememberMatchSearch(search: MatchSearch) {
  last = search;
}
export const lastMatchSearch = () => last;
