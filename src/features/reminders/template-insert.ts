import type { MessageKey } from "./core";
import { TEMPLATE_MAX } from "./text";

/** Dados que a dona pode pôr no texto. Puro: a barra acima do teclado e os testes usam. */
export type TemplateVar = { token: string; label: string; hint: string };

const NOME = { token: "{nome}", label: "Nome", hint: "nome do cliente" };
const DIA = { token: "{dia}", label: "Dia", hint: "hoje, amanhã ou a data" };
const HORA = { token: "{hora}", label: "Hora", hint: "horário" };
const LOCAL = { token: "{estabelecimento}", label: "Local", hint: "nome do estabelecimento" };
const SINAL = { token: "{sinal}", label: "Sinal", hint: "valor do sinal que falta" };

const BASE: TemplateVar[] = [
  NOME,
  { token: "{servico}", label: "Serviço", hint: "serviço" },
  DIA,
  HORA,
  { token: "{valor}", label: "Valor", hint: "valor do atendimento" },
  LOCAL,
  { token: "{endereco}", label: "Endereço", hint: "endereço do estabelecimento" },
  { token: "{mapa}", label: "Mapa", hint: "link do mapa do estabelecimento" },
  { token: "{profissional}", label: "Profissional", hint: "quem atende (some se o estabelecimento tem só uma)" },
];

export function varsFor(key: MessageKey): TemplateVar[] {
  // Nas respostas o app só sabe o nome, o dia e a hora do horário.
  if (key === "replies") return [NOME, DIA, HORA, LOCAL];
  if (key === "deposit") return [...BASE.slice(0, 4), SINAL, ...BASE.slice(4)];
  return BASE;
}

/** Troca a seleção pelo dado. `null` quando passaria do limite: não corta a chave no meio. */
export function insertToken(
  text: string,
  start: number,
  end: number,
  token: string,
): { text: string; caret: number } | null {
  const next = text.slice(0, start) + token + text.slice(end);
  if (next.length > TEMPLATE_MAX) return null;
  return { text: next, caret: start + token.length };
}
