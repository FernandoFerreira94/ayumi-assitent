import { catalog, findCat, type CustomCategoryRow } from "@/features/finance/category-ui";
import { SEGMENTS } from "@/features/salon/schema";
import { todayStr } from "@/lib/dates";
import { maskPhone } from "@/lib/phone";
import { toCsvGrid } from "./export-csv";

const moneyFmt = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Reais no padrão pt-BR (1.234,56) a partir de centavos inteiros. A soma fica em centavos; aqui só formata. */
export const formatCents = (cents: number) => moneyFmt.format(cents / 100);

/** YYYY-MM-DD → dd/mm/aaaa. */
export function formatDayBr(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  return `${d}/${m}/${y}`;
}

/**
 * Período do demonstrativo: menor e maior data entre os atendimentos concluídos
 * (dia de `startsAt` em America/Sao_Paulo) e as despesas (`spent_on`).
 * Sem nenhum dos dois, "-".
 */
export function demonstrativoPeriod(isoDates: string[]): string {
  if (!isoDates.length) return "-";
  const sorted = [...isoDates].sort();
  return `${formatDayBr(sorted[0]!)} a ${formatDayBr(sorted.at(-1)!)}`;
}

/** Telefone comercial E.164 (+55...) como a dona vê no app: (12) 99999-0000. Campo vazio fica em branco. */
export function formatExportPhone(e164: string | null | undefined): string {
  if (!e164?.trim()) return "";
  const raw = e164.trim();
  if (!raw.startsWith("+55")) return raw;
  const digits = raw.slice(3).replace(/\D/g, "");
  return digits.length === 10 || digits.length === 11 ? maskPhone(digits) : raw;
}

/** Rótulos dos segmentos, na ordem salva. Id desconhecido permanece como está. */
export function segmentLabels(ids: string[] | null | undefined): string {
  if (!ids?.length) return "";
  const label = new Map<string, string>(SEGMENTS.map(([id, name]) => [id, name]));
  return ids.map((id) => label.get(id) ?? id).join(", ");
}

export type DemonstrativoExpense = {
  spentOn: string;
  amountCents: number;
  category: string;
  note: string | null;
};

export type DemonstrativoInput = {
  studio: string;
  ownerName: string | null;
  businessPhone: string | null;
  segments: string[];
  now?: Date;
  /** Instante de cada atendimento concluído; o dia entra no período (America/Sao_Paulo). */
  doneStartsAt: Date[];
  expenses: DemonstrativoExpense[];
  /** Soma em centavos só dos agendamentos com status `done`. */
  receitaCents: number;
  /** Categorias criadas pelo salão (nome no lugar do id). */
  categories?: CustomCategoryRow[];
};

const cols = (label: string, value: string | number = ""): (string | number)[] => [label, value, "", ""];

/** Monta o despesas.csv como demonstrativo de despesas e lucro (opção A). */
export function buildDespesasDemonstrativo(input: DemonstrativoInput): string {
  const now = input.now ?? new Date();
  const cats = catalog(input.categories ?? []);
  const dates = [...input.doneStartsAt.map((d) => todayStr(d)), ...input.expenses.map((e) => e.spentOn)];
  const despesaCents = input.expenses.reduce((sum, e) => sum + e.amountCents, 0);
  const lucroCents = input.receitaCents - despesaCents;

  return toCsvGrid([
    cols("Bubbly · Demonstrativo de despesas e lucro"),
    cols("Estabelecimento", input.studio),
    cols("Responsável", input.ownerName ?? ""),
    cols("Telefone", formatExportPhone(input.businessPhone)),
    cols("Segmentos", segmentLabels(input.segments)),
    cols("Período", demonstrativoPeriod(dates)),
    cols("Gerado em", formatDayBr(todayStr(now))),
    ["", "", "", ""],
    cols("RESUMO"),
    cols("Receita (atendimentos concluídos)", formatCents(input.receitaCents)),
    cols("Despesas", formatCents(despesaCents)),
    cols("Lucro", formatCents(lucroCents)),
    ["", "", "", ""],
    cols("DESPESAS"),
    ["data", "valor", "categoria", "nota"],
    ...input.expenses.map((e) => [
      formatDayBr(e.spentOn),
      formatCents(e.amountCents),
      findCat(cats, e.category).label,
      e.note ?? "",
    ]),
  ]);
}
