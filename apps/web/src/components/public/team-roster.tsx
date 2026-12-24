import { LINEUP_ROLE_LABELS } from "@it3k/db/competition-rules";
import { Avatar, AvatarFallback, AvatarImage } from "@it3k/ui/components/avatar";

import { ClipboardListIcon, type LucideIcon, ShirtIcon, UsersRoundIcon } from "lucide-react";
import type { ReactNode } from "react";

import { imageAt } from "@/lib/files";
import { Crest } from "@/components/site/arena-match";
import type { MatchPageSide } from "@/lib/public-competition";

type Member = MatchPageSide["members"][number];

function ShirtNumber({ value }: { value: number | null }) {
  return (
    <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-ci-bone/10 font-display text-xl leading-none font-black tabular-nums">
      {value ?? "–"}
    </span>
  );
}

function GroupTitle({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <h4 className="flex items-center gap-1.5 text-xs font-medium text-ci-bone/50">
      <Icon className="size-3.5 text-ci-scarlet" aria-hidden />
      {children}
    </h4>
  );
}

function MemberList({ members }: { members: Member[] }) {
  return (
    <ul className="grid gap-1.5 lg:grid-cols-2">
      {members.map((member, index) => (
        <li
          key={`${member.shirtNumber}-${member.name}-${index}`}
          className="flex min-w-0 items-center gap-3"
        >
          <ShirtNumber value={member.shirtNumber} />
          <span className="truncate">{member.name}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * A side's athletes (first name and shirt number), split into starters and
 * subs when the match has a lineup, and the team's officials.
 */
export function TeamRoster({ side }: { side: MatchPageSide }) {
  const starters = side.members.filter((m) => m.role === "starter");
  const subs = side.members.filter((m) => m.role === "sub");
  const unassigned = side.members.filter((m) => m.role === null);
  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-ci-bone/10 bg-ci-bone/[0.04] p-4 sm:p-5">
      <h3 className="flex items-center gap-3 border-b border-ci-bone/10 pb-4 text-lg font-bold">
        <Crest institution={side.team?.institution} />
        <span className="truncate">{side.name || "รอผล"}</span>
      </h3>
      {side.members.length === 0 ? (
        <p className="text-sm text-ci-bone/50">ยังไม่มีรายชื่อนักกีฬา</p>
      ) : (
        <div className="flex flex-col gap-4">
          {starters.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <GroupTitle icon={ShirtIcon}>{LINEUP_ROLE_LABELS.starter}</GroupTitle>
              <MemberList members={starters} />
            </div>
          )}
          {subs.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <GroupTitle icon={UsersRoundIcon}>{LINEUP_ROLE_LABELS.sub}</GroupTitle>
              <MemberList members={subs} />
            </div>
          )}
          {unassigned.length > 0 && <MemberList members={unassigned} />}
        </div>
      )}
      {side.officials.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-ci-bone/10 pt-4">
          <GroupTitle icon={ClipboardListIcon}>เจ้าหน้าที่ทีม</GroupTitle>
          <ul className="flex flex-col gap-2">
            {side.officials.map((official, index) => (
              <li key={`${official.name}-${index}`} className="flex items-center gap-3">
                <Avatar>
                  {official.photoUrl && (
                    <AvatarImage src={imageAt(official.photoUrl, 160)} alt="" />
                  )}
                  <AvatarFallback>{official.name.slice(0, 1)}</AvatarFallback>
                </Avatar>
                <div className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-medium">{official.name}</span>
                  {(official.position || official.description) && (
                    <span className="text-xs text-ci-bone/50">
                      {[official.position, official.description].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
