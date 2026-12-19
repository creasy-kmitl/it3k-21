// Pure placement suggestion logic from a division's finished matches and group
// standings. Keeps final medal approval manual while saving staff from manual
// transcription across knockout brackets, multi-team races and round-robins.
import { THIRD_PLACE_STAGE, knockoutStageName } from "@it3k/db/competition-rules";

import type { MatchListItem } from "@/lib/competition-matches";
import type { StandingsDivision } from "@/lib/public-competition";

export type PlacementRank = 1 | 2 | 3 | 4;
export type PlacementDraft = Record<string, PlacementRank | null>;

export type PlacementSuggestion = {
  draft: PlacementDraft;
  sourceLabel: string;
};

const FINAL_STAGE = knockoutStageName(2);
const SEMIFINAL_STAGE = knockoutStageName(4);

function isPlacementRank(place: number | null | undefined): place is PlacementRank {
  return place === 1 || place === 2 || place === 3 || place === 4;
}

function isWinningOutcome(outcome: string | null) {
  return outcome === "win" || outcome === "walkover_win";
}

function isLosingOutcome(outcome: string | null) {
  return outcome === "loss" || outcome === "forfeit";
}

function isThirdPlaceStage(stageName: string) {
  const name = stageName.trim();
  return name === THIRD_PLACE_STAGE || name.includes("ชิงอันดับ 3") || name.includes("ชิงที่ 3");
}

function isFinalStage(stageName: string) {
  const name = stageName.trim();
  if (isThirdPlaceStage(name) || name.includes("รอบรอง")) return false;
  return name === FINAL_STAGE || name.includes("ชิงชนะเลิศ");
}

function isSemifinalStage(stageName: string) {
  const name = stageName.trim();
  return name === SEMIFINAL_STAGE || name.includes("รอบรองชนะเลิศ");
}

function winnerAndLoser(
  match: MatchListItem,
  validTeamIds: ReadonlySet<string>,
): { winnerId: string; loserId: string | null } | null {
  const sides = match.participants.filter(
    (side): side is MatchListItem["participants"][number] & { teamId: string } =>
      side.teamId !== null && validTeamIds.has(side.teamId),
  );
  if (sides.length !== 2) return null;
  const [first, second] = sides as [
    MatchListItem["participants"][number] & { teamId: string },
    MatchListItem["participants"][number] & { teamId: string },
  ];

  const winner =
    sides.find((side) => isWinningOutcome(side.outcome)) ??
    sides.find((side) => side.rank === 1) ??
    (first.score !== null && second.score !== null && first.score !== second.score
      ? first.score > second.score
        ? first
        : second
      : null);
  if (!winner) return null;

  const loser = sides.find((side) => side.id !== winner.id) ?? null;
  return { winnerId: winner.teamId, loserId: loser?.teamId ?? null };
}

function suggestFromKnockout(
  finished: readonly MatchListItem[],
  validTeamIds: ReadonlySet<string>,
): PlacementSuggestion | null {
  const finalMatch = [...finished].reverse().find((match) => isFinalStage(match.stageName));
  if (!finalMatch) return null;

  const finalResult = winnerAndLoser(finalMatch, validTeamIds);
  if (!finalResult) return null;

  const draft: PlacementDraft = { [finalResult.winnerId]: 1 };
  if (finalResult.loserId && finalResult.loserId !== finalResult.winnerId) {
    draft[finalResult.loserId] = 2;
  }

  const thirdMatch = [...finished].reverse().find((match) => isThirdPlaceStage(match.stageName));
  if (thirdMatch) {
    const thirdResult = winnerAndLoser(thirdMatch, validTeamIds);
    if (thirdResult) {
      if (!(thirdResult.winnerId in draft)) draft[thirdResult.winnerId] = 3;
      if (thirdResult.loserId && !(thirdResult.loserId in draft)) {
        draft[thirdResult.loserId] = 4;
      }
      return { draft, sourceLabel: "จากนัดชิงชนะเลิศและชิงอันดับ 3" };
    }
  }

  const feederIds = new Set(
    finalMatch.participants
      .map((side) => side.sourceMatchId)
      .filter((id): id is string => id !== null),
  );
  const semifinals = finished.filter(
    (match) =>
      match.id !== finalMatch.id &&
      (feederIds.has(match.id) || isSemifinalStage(match.stageName)),
  );
  let addedJointThird = false;
  for (const semi of semifinals) {
    const loserSide = semi.participants.find(
      (side) =>
        side.teamId !== null &&
        validTeamIds.has(side.teamId) &&
        !(side.teamId in draft) &&
        (isLosingOutcome(side.outcome) || side.rank === 2),
    );
    const fallbackLoser = loserSide?.teamId ?? winnerAndLoser(semi, validTeamIds)?.loserId ?? null;
    if (fallbackLoser && !(fallbackLoser in draft)) {
      draft[fallbackLoser] = 3;
      addedJointThird = true;
    }
  }

  return {
    draft,
    sourceLabel: addedJointThird ? "จากนัดชิงชนะเลิศและรอบรองชนะเลิศ (ที่ 3 ร่วม)" : "จากนัดชิงชนะเลิศ",
  };
}

function suggestFromRace(
  finished: readonly MatchListItem[],
  validTeamIds: ReadonlySet<string>,
): PlacementSuggestion | null {
  const candidates = finished.filter(
    (match) =>
      match.participants.length >= 3 &&
      match.participants.some(
        (side) => side.teamId !== null && validTeamIds.has(side.teamId) && isPlacementRank(side.rank),
      ),
  );
  const target =
    [...candidates].reverse().find((match) => isFinalStage(match.stageName)) ?? candidates.at(-1);
  if (!target) return null;

  const draft: PlacementDraft = {};
  for (const side of target.participants) {
    if (side.teamId && validTeamIds.has(side.teamId) && isPlacementRank(side.rank)) {
      draft[side.teamId] = side.rank;
    }
  }
  return Object.keys(draft).length > 0
    ? { draft, sourceLabel: "จากผลจัดอันดับแมตช์ที่จบแล้ว" }
    : null;
}

function suggestFromStandings(
  standings: StandingsDivision | undefined,
  validTeamIds: ReadonlySet<string>,
): PlacementSuggestion | null {
  if (!standings || standings.groups.length !== 1) return null;
  const group = standings.groups[0];
  if (!group || !group.rows.some((row) => row.played > 0)) return null;

  const draft: PlacementDraft = {};
  for (const row of group.rows) {
    if (validTeamIds.has(row.team.id) && isPlacementRank(row.rank)) {
      draft[row.team.id] = row.rank;
    }
  }
  return Object.keys(draft).length > 0 ? { draft, sourceLabel: "จากตารางคะแนนในสาย" } : null;
}

/**
 * Derives suggested 1st to 4th places from finished non-friendly results:
 * knockout finals first, then multi-team race rankings, then a single
 * round-robin group table. Returns null when nothing is decided yet.
 */
export function suggestPlacements({
  matches,
  standings,
  teamIds,
}: {
  matches: readonly MatchListItem[];
  standings?: StandingsDivision;
  teamIds: readonly string[];
}): PlacementSuggestion | null {
  const validTeamIds = new Set(teamIds);
  const finished = matches.filter(
    (match) =>
      match.parentMatchId === null &&
      !match.friendly &&
      match.status === "finished" &&
      match.outcome !== "no_contest",
  );

  return (
    suggestFromKnockout(finished, validTeamIds) ??
    suggestFromRace(finished, validTeamIds) ??
    suggestFromStandings(standings, validTeamIds)
  );
}
