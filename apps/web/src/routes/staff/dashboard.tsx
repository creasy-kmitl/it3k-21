import { createFileRoute } from "@tanstack/react-router";
import { LayoutDashboard } from "lucide-react";

import { Upcoming } from "@/components/calendar/upcoming";
import { PageHeader } from "@/components/page-header";
import { StaffWork } from "@/components/staff-work";
import { useNow } from "@/hooks/use-now";

export const Route = createFileRoute("/staff/dashboard")({
  component: RouteComponent,
});

function RouteComponent() {
  const { session } = Route.useRouteContext();
  const now = useNow();

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        icon={LayoutDashboard}
        title="หน้าหลัก"
        description={`ยินดีต้อนรับ ${session.data?.user.name ?? ""}`}
      />
      <StaffWork now={now} />
      <Upcoming now={now} departmentId={session.data?.user.departmentId ?? null} />
    </div>
  );
}
