import { parseSupportPhone } from "@/features/support/contact-rules";
import type { LeadInput } from "./leads";

/** O que o modelo preencheu a partir da mensagem do dono. Nada aqui vale antes de `checkForm`. */
export type Form = {
  nome: string | null;
  telefone: string | null;
  email: string | null;
  nota: string | null;
  dias: number | null;
  boas_vindas: boolean;
};
export type Order = { lead: LeadInput; days: number | null; welcome: boolean };
export type Checked = { ok: true; order: Order } | { ok: false; ask: string };

export const MAX_DAYS = 90;
const NAME_MAX = 80;
const NOTE_MAX = 300;

const plain = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[!.,]+/g, " ").replace(/\s+/g, " ").trim();

const YES = new Set(["sim", "s", "pode", "pode sim", "sim pode", "pode fazer", "isso", "isso mesmo", "ok", "confirmo", "👍"]);
const NO = new Set(["nao", "cancela", "deixa", "deixa quieto", "nao faz"]);

export const isYes = (text: string): boolean => YES.has(plain(text));
export const isNo = (text: string): boolean => NO.has(plain(text));
export const needsYes = (o: Order): boolean => o.days !== null || o.welcome;

const no = (ask: string): Checked => ({ ok: false, ask });

/** `written`: o que o dono escreveu na conversa. Telefone e e-mail precisam estar lá, não podem vir do modelo. */
export function checkForm(form: Form, written: string[]): Checked {
  const name = form.nome?.replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
  if (!name) return no("Qual é o nome da pessoa?");
  let phone: string | null = null;
  if (form.telefone) {
    phone = parseSupportPhone(form.telefone);
    const national = phone?.slice(3);
    if (!national || !written.some((m) => m.replace(/\D/g, "").includes(national)))
      return no("O telefone parece incompleto. Me manda com DDD?");
  }
  const email = form.email?.trim().toLowerCase() || null;
  if (email && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !written.some((m) => m.toLowerCase().includes(email))))
    return no("Qual é o e-mail certinho?");
  if (!phone && !email) return no("Qual é o telefone ou o e-mail?");
  const days = form.dias;
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > MAX_DAYS))
    return no(`Consigo liberar de 1 a ${MAX_DAYS} dias. Quantos você quer?`);
  if (form.boas_vindas && !phone) return no("Para mandar a mensagem, preciso do telefone com DDD. Qual é?");
  const note = form.nota?.trim().slice(0, NOTE_MAX) || null;
  return { ok: true, order: { lead: { name, phone, email, note }, days, welcome: form.boas_vindas } };
}
