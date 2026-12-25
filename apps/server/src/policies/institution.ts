// Which institution an account belongs to, and whether anyone but the account
// says so. Participants pick their own in the profile form.
import { type Institution, institutionsOfEmail } from "@it3k/db/profile";
import { user } from "@it3k/db/schema/auth";
import { userProfile } from "@it3k/db/schema/profile";
import { type SQL, sql } from "drizzle-orm";

type Account = {
  /** Set by staff or an invitation. */
  institution: Institution | null;
  email: string;
  /** What the account picked in its profile. */
  declared: string | null | undefined;
};

/**
 * What staff set, else what the address's domain says, else what the account
 * picked. A domain shared by campuses confirms a pick among them and refuses
 * any other.
 */
export function institutionOf({ institution, email, declared }: Account): {
  institution: Institution | null;
  /** False when only the account itself says so. */
  confirmed: boolean;
} {
  if (institution) return { institution, confirmed: true };
  const picked = (declared || null) as Institution | null;
  const byEmail = institutionsOfEmail(email);
  if (byEmail.length === 0) return { institution: picked, confirmed: false };
  if (picked && byEmail.includes(picked)) return { institution: picked, confirmed: true };
  const only = byEmail.length === 1 ? byEmail[0] : undefined;
  return only ? { institution: only, confirmed: true } : { institution: null, confirmed: false };
}

/** SQL: the same institution, for a query on `user` left joined to `user_profile`. */
export function institutionSql(): SQL {
  const picked = sql`nullif(json_extract(${userProfile.values}, '$.institution'), '')`;
  const on = (domain: string) =>
    sql`(lower(${user.email}) like ${`%@${domain}`} or lower(${user.email}) like ${`%.${domain}`})`;
  return sql`case
    when ${user.institution} is not null then ${user.institution}
    when ${on("kmitl.ac.th")} then 'kmitl'
    when ${on("kmutt.ac.th")} then 'kmutt'
    when ${on("kmutnb.ac.th")} then case when ${picked} like 'kmutnb-%' then ${picked} end
    else ${picked}
  end`;
}
