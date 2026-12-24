/** @jsxImportSource react */
import { Text } from "@react-email/components";
import {
  EmailLayout,
  type EmailContext,
  type InfoRow,
  InfoTable,
  mutedText,
  PrimaryButton,
  text,
} from "../components/layout";
import type { RoleGrantedJob } from "../jobs";
import { KIND_LABELS } from "./invitation";

export const roleGrantedSubject = () => "คุณได้รับสิทธิ์ทีมงาน";

export function RoleGrantedEmail({ job, ctx }: { job: RoleGrantedJob; ctx: EmailContext }) {
  const { role, department, grantedBy } = job.grant;
  const rows: InfoRow[] = [
    { label: "บัญชี", value: job.to.email },
    { label: "บทบาท", value: role === "admin" ? "ผู้ดูแลระบบ" : KIND_LABELS[role] },
  ];
  if (department) rows.push({ label: "ฝ่าย", value: department });
  if (grantedBy) rows.push({ label: "ให้สิทธิ์โดย", value: grantedBy });

  return (
    <EmailLayout ctx={ctx} preview="บัญชีของคุณเข้าระบบทีมงาน IT3Kings ได้แล้ว" title="คุณได้รับสิทธิ์ทีมงาน">
      <Text style={text}>สวัสดีครับ/ค่ะ บัญชีของคุณเข้าระบบทีมงานได้แล้ว กดปุ่มด้านล่างเพื่อเริ่มใช้งาน</Text>
      <InfoTable rows={rows} />
      <PrimaryButton href={`${ctx.webOrigin}/staff/dashboard`}>เข้าระบบทีมงาน</PrimaryButton>
      <Text style={mutedText}>
        เข้าสู่ระบบด้วยบัญชี Google ของอีเมล {job.to.email} ถ้าคิดว่าได้รับสิทธิ์นี้โดยไม่ถูกต้อง ให้แจ้งผู้ที่ให้สิทธิ์
      </Text>
    </EmailLayout>
  );
}
