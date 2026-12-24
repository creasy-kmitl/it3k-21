import type { TeamIssue } from "@it3k/db/team-rules";
import { Alert, AlertDescription } from "@it3k/ui/components/alert";
import { Badge } from "@it3k/ui/components/badge";
import { CircleAlert, CircleCheck } from "lucide-react";

/** What a team still lacks, or that it is ready. */
export function TeamIssueList({ issues }: { issues: readonly TeamIssue[] }) {
  if (issues.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400">
        <CircleCheck className="size-4 shrink-0" aria-hidden />
        ทีมครบตามเงื่อนไขแล้ว
      </p>
    );
  }
  return (
    <Alert variant="warning" role="note">
      <CircleAlert aria-hidden />
      <AlertDescription>
        <ul aria-label="สิ่งที่ยังไม่ครบ" className="flex flex-col gap-1.5">
          {issues.map((issue) => (
            <li key={`${issue.code}-${issue.message}`}>{issue.message}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}

/** A count of issues for lists and tabs; nothing when the team is ready. */
export function TeamIssueBadge({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <Badge variant="warning">
      <CircleAlert data-icon="inline-start" aria-hidden />
      {count} เรื่อง
    </Badge>
  );
}
