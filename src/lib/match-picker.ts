import { fold } from "@/features/appointments/deposit-list";

/** Só o telefone como `phoneLabel` mostra: preço e @ do Instagram não entram na busca por número. */
const PHONE_HINT = /^\(\d{2}\)/;

/** Busca dos seletores de cliente: pelo nome (sem acento) ou, digitando só número, pelo telefone. */
export function matchesPicker({ label, hint }: { label: string; hint?: string }, query: string): boolean {
  const q = fold(query);
  if (fold(label).includes(q)) return true;
  if (!hint || !PHONE_HINT.test(hint) || !/^[\d\s()+-]+$/.test(q)) return false;
  // Número colado com o 55 do país: o telefone na tela vem sem ele
  const digits = q.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  return digits !== "" && hint.replace(/\D/g, "").includes(digits);
}
