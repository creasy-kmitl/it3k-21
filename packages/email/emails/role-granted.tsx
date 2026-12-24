import { RoleGrantedEmail } from "../src/templates/role-granted";
import { sampleContext, sampleRoleGranted } from "../src/fixtures";

export default function Preview() {
  return <RoleGrantedEmail job={sampleRoleGranted} ctx={sampleContext} />;
}
