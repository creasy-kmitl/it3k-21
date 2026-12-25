import { z } from "zod";

export const GiB = 1024 ** 3;
export const MiB = 1024 ** 2;
export const MAX_FILE_SIZE = 50 * MiB;
export const MAX_PHOTO_SIZE = 10 * MiB;
export const MAX_FILES_PER_USER = 1000;
export const MAX_PENDING_UPLOADS = 10;
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PREFIXES = ["นาย", "นาง", "นางสาว"] as const;
export const INSTITUTIONS = [
  {
    id: "kmitl",
    name: "สถาบันเทคโนโลยีพระจอมเกล้าเจ้าคุณทหารลาดกระบัง",
    short: "สจล.",
    logo: "/institutions/kmitl.svg",
  },
  {
    id: "kmutt",
    name: "มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าธนบุรี",
    short: "มจธ.",
    logo: "/institutions/kmutt.png",
  },
  {
    id: "kmutnb-bangkok",
    name: "มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ วิทยาเขตกรุงเทพฯ",
    short: "มจพ. กรุงเทพฯ",
    logo: "/institutions/kmutnb.png",
  },
  {
    id: "kmutnb-prachinburi",
    name: "มหาวิทยาลัยเทคโนโลยีพระจอมเกล้าพระนครเหนือ วิทยาเขตปราจีนบุรี",
    short: "มจพ. ปราจีนบุรี",
    logo: "/institutions/kmutnb.png",
  },
] as const;
export const INSTITUTION_IDS = ["kmitl", "kmutt", "kmutnb-bangkok", "kmutnb-prachinburi"] as const;
export type Institution = (typeof INSTITUTION_IDS)[number];
/** The host institution: its registration leaders run the sport system with Tech/Live. */
export const HOST_INSTITUTION: Institution = "kmitl";

/** Heads and viceheads are KMITL's; an account without an institution becomes KMITL's on taking a seat. */
export function mayHoldSeat(institution: string | null) {
  return institution === null || institution === HOST_INSTITUTION;
}

/**
 * Institution email domains (and their subdomains, such as email.kmutnb.ac.th).
 * A Google account on one of these may sign in for the first time on its own;
 * any other address needs an invitation (packages/auth).
 */
export const SELF_SIGNUP_DOMAINS = ["kmitl.ac.th", "kmutt.ac.th", "kmutnb.ac.th"] as const;

function emailDomain(email: string) {
  const at = email.lastIndexOf("@");
  return at < 0
    ? ""
    : email
        .slice(at + 1)
        .trim()
        .toLowerCase();
}

function onDomain(domain: string, base: string) {
  return domain === base || domain.endsWith(`.${base}`);
}

export function isSelfSignupEmail(email: string) {
  const domain = emailDomain(email);
  return SELF_SIGNUP_DOMAINS.some((base) => onDomain(domain, base));
}

/** The institutions an address's domain can belong to; none for any other address. */
export function institutionsOfEmail(email: string): Institution[] {
  const domain = emailDomain(email);
  const base = SELF_SIGNUP_DOMAINS.find((item) => onDomain(domain, item));
  // KMUTNB's campuses share one domain.
  const prefix = base?.split(".", 1)[0];
  return prefix
    ? INSTITUTIONS.map(({ id }) => id).filter((id) => id === prefix || id.startsWith(`${prefix}-`))
    : [];
}

export function suggestedInstitution(email: string) {
  const domain = emailDomain(email);
  if (onDomain(domain, "kmitl.ac.th")) return "kmitl";
  if (onDomain(domain, "kmutt.ac.th")) return "kmutt";
  return "";
}

const text = z.string().max(100, "กรอกได้ไม่เกิน 100 ตัวอักษร");
const medical = z.string().max(2000, "กรอกได้ไม่เกิน 2,000 ตัวอักษร");
const phone = z.string().max(32, "กรอกเบอร์โทรไม่เกิน 32 ตัวอักษร");
export const draftSchema = z.strictObject({
  prefix: z.enum(["", ...PREFIXES]),
  firstName: text,
  lastName: text,
  nickname: text,
  phone,
  photoFileId: z.string().max(100),
  medicalConditions: medical,
  drugAllergies: medical,
  foodAllergies: medical,
  dietaryRestrictions: medical,
  institution: z.enum(["", ...INSTITUTION_IDS]),
});
export type ProfileValues = z.infer<typeof draftSchema>;
export const EMPTY_PROFILE: ProfileValues = {
  prefix: "",
  firstName: "",
  lastName: "",
  nickname: "",
  phone: "",
  photoFileId: "",
  medicalConditions: "",
  drugAllergies: "",
  foodAllergies: "",
  dietaryRestrictions: "",
  institution: "",
};
export const profileSchema = draftSchema.extend({
  prefix: z.enum(PREFIXES, { error: "เลือกคำนำหน้า" }),
  firstName: text.trim().min(1, "กรอกชื่อ"),
  lastName: text.trim().min(1, "กรอกนามสกุล"),
  nickname: text.trim().min(1, "กรอกชื่อเล่น"),
  phone: phone
    .trim()
    .transform((value) => value.replace(/[\s-]/g, ""))
    .refine((value) => /^(0\d{9}|\+66\d{9})$/.test(value), "กรอกเบอร์โทร 10 หลัก หรือรูปแบบ +66"),
  photoFileId: z.string().min(1, "เลือกรูปภาพ"),
  institution: z.enum(["kmitl", "kmutt", "kmutnb-bangkok", "kmutnb-prachinburi"], {
    error: "เลือกมหาวิทยาลัย/สถาบัน",
  }),
});
export const draftInput = z.strictObject({
  userId: z.string().min(1),
  revision: z.number().int().nonnegative(),
  values: draftSchema,
});
export const submitInput = z.strictObject({
  userId: z.string().min(1),
  revision: z.number().int().nonnegative(),
  values: profileSchema,
});
