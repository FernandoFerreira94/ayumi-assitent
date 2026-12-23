/** Regras puras do cadastro do profissional e do Pix do primeiro acesso (sem banco, roda no navegador). */
import { fail, ok, type ActionResult } from "@/lib/errors";
import { toE164 } from "@/lib/phone";
import { validCpf } from "@/features/wallet/pix-brcode";
import type { Bond } from "./terms";

export const PROFESSIONS: readonly string[] = [
  "Cabeleireiro",
  "Designer de sobrancelha",
  "Manicure",
  "Barbeiro",
  "Maquiador",
  "Esteticista",
];

export type ProfileInput = {
  name: string;
  fullName: string;
  /** YYYY-MM-DD */
  birthDate: string;
  instagram: string | null;
  phone: string;
  email: string;
  profession: string;
  bond: Bond;
};

export type Profile = Omit<ProfileInput, "phone" | "birthDate"> & { phoneE164: string; birthDate: string | null };

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Celular BR (DDD + 9 dígitos começando em 9) em E.164; o convite vai pelo WhatsApp. */
export const mobileE164 = (raw: string): string | null => {
  const e164 = toE164(raw);
  return e164 && /^\+55\d{2}9\d{8}$/.test(e164) ? e164 : null;
};

/** Nascimento é opcional; preenchido, tem de ser data real com idade entre 14 e 100 anos em `today`. */
function validBirthDate(iso: string, today: string): boolean {
  if (!iso) return true;
  const date = new Date(`${iso}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(date.getTime()) || !date.toISOString().startsWith(iso))
    return false;
  const age = Number(today.slice(0, 4)) - Number(iso.slice(0, 4)) - (today.slice(5) < iso.slice(5) ? 1 : 0);
  return age >= 14 && age <= 100;
}

/** "@x", "instagram.com/x/" ou "x" → "x"; vazio ou inválido → null. */
export function normalizeInstagram(raw: string): string | null {
  const handle = raw
    .trim()
    .toLowerCase()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//, "")
    .replace(/^@/, "")
    .split(/[/?]/)[0];
  return /^[a-z0-9._]{1,30}$/.test(handle) ? handle : null;
}

const cleanFullName = (raw: string): string | null => {
  const fullName = raw.trim().replace(/\s+/g, " ");
  return fullName.length >= 5 && fullName.length <= 120 && fullName.includes(" ") ? fullName : null;
};

export type MyProfileInput = { fullName: string; birthDate: string; instagram: string | null };

/** O que o profissional confere no primeiro acesso; o resto do cadastro é da dona. */
export function validateMyProfile(
  input: MyProfileInput,
  today: string,
): ActionResult<Omit<MyProfileInput, "birthDate"> & { birthDate: string | null }> {
  const fullName = cleanFullName(input.fullName);
  if (!fullName) return fail("VALIDATION", "fullName");
  if (!validBirthDate(input.birthDate, today)) return fail("VALIDATION", "birthDate");
  return ok({ fullName, birthDate: input.birthDate || null, instagram: normalizeInstagram(input.instagram ?? "") });
}

/** Máscara dd/mm/aaaa. */
export const maskDate = (v: string) =>
  v
    .replace(/\D/g, "")
    .slice(0, 8)
    .replace(/^(\d{2})(\d)/, "$1/$2")
    .replace(/^(\d{2}\/\d{2})(\d)/, "$1/$2");
/** dd/mm/aaaa → aaaa-mm-dd; incompleta volta como veio, para o servidor recusar em vez de tratar como vazia. */
export const isoDate = (v: string) => (/^\d{2}\/\d{2}\/\d{4}$/.test(v) ? v.split("/").reverse().join("-") : v);

export function validateProfile(input: ProfileInput, today: string): ActionResult<Profile> {
  const name = input.name.trim();
  const fullName = cleanFullName(input.fullName);
  const email = input.email.trim().toLowerCase();
  const profession = input.profession.trim();
  const phoneE164 = mobileE164(input.phone);

  if (name.length < 2 || name.length > 60) return fail("VALIDATION", "name");
  if (!fullName) return fail("VALIDATION", "fullName");
  if (!validBirthDate(input.birthDate, today)) return fail("VALIDATION", "birthDate");
  if (!phoneE164) return fail("VALIDATION", "phone");
  if (!EMAIL.test(email) || email.length > 254) return fail("VALIDATION", "email");
  if (!profession || profession.length > 40) return fail("VALIDATION", "profession");

  return ok({
    name,
    fullName,
    birthDate: input.birthDate || null,
    instagram: normalizeInstagram(input.instagram ?? ""),
    phoneE164,
    email,
    profession,
    bond: input.bond,
  });
}

/** CLT segue horários e serviços do salão; parceria e aluguel montam os próprios. */
export const setupModeOf = (bond: Bond): "salon" | "own" => (bond === "employee" ? "salon" : "own");

export const PIX_KEY_TYPES = ["phone", "cpf", "email", "random"] as const;
export type PixKeyType = (typeof PIX_KEY_TYPES)[number];
export type Pix = { type: PixKeyType; key: string; holder: string };

const PIX_KEY: Record<PixKeyType, (raw: string) => string | null> = {
  phone: mobileE164,
  cpf: (raw) => {
    const digits = raw.replace(/\D/g, "");
    return validCpf(digits) ? digits : null;
  },
  email: (raw) => (EMAIL.test(raw.trim()) ? raw.trim().toLowerCase() : null),
  random: (raw) => {
    const key = raw.trim().toLowerCase();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(key) ? key : null;
  },
};

export function validatePix(input: Pix): ActionResult<Pix> {
  const key = PIX_KEY[input.type]?.(input.key);
  if (!key) return fail("VALIDATION", "key");
  const holder = input.holder.trim();
  if (holder.length < 3 || holder.length > 120) return fail("VALIDATION", "holder");
  return ok({ type: input.type, key, holder });
}
