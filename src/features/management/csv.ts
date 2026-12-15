// Planilha da Gestão (Exportar): uma linha por profissional, no formato do Excel brasileiro.
import { toCsvGrid } from "@/features/salon/export-csv";
import { settlementOf } from "./core";
import type { ManagementView, ProRow } from "./load";
import { BOND_LABEL } from "./ui/Stat";

const HEADER = ["Profissional", "Vínculo", "Atendimentos", "Ocupação (%)", "Faltas (%)"];
const MONEY_HEADER = ["Recebido (R$)", "Parte da profissional (R$)", "Acerto (R$)", "Situação"];

/** 284800 → "2848,00": sem separador de milhar, para a planilha somar a coluna. Null fica vazio. */
const money = (cents: number | null) => (cents == null ? null : (cents / 100).toFixed(2).replace(".", ","));

/** Acerto sem sinal: o lado vai na coluna Situação (saldo zero, vazio). */
function settlement(p: ProRow): [string | null, string | null] {
  const s = settlementOf(p.balanceCents, p.direction);
  return s ? [money(s.cents), s.side] : [null, null];
}

/**
 * CSV da Gestão (separador ";", BOM UTF-8). Sem `seeMoney` (dona com a comissão desligada) as colunas de dinheiro
 * nem existem: não depende só do loader mandar null. `professionalId`: só a linha dela (id desconhecido, só o
 * cabeçalho).
 */
export function toCsv(view: ManagementView, professionalId?: string): string {
  const pros = professionalId ? view.pros.filter((p) => p.professionalId === professionalId) : view.pros;
  const withMoney = view.seeMoney;
  return toCsvGrid([
    withMoney ? [...HEADER, ...MONEY_HEADER] : HEADER,
    ...pros.map((p) => [
      p.name,
      p.isOwner ? "Responsável" : BOND_LABEL[p.bond],
      p.appointments,
      p.occupancyPct,
      p.noShowPct,
      ...(withMoney ? [money(p.receivedCents), money(p.shareCents), ...settlement(p)] : []),
    ]),
  ]);
}

/** "gestao-2026-11.csv": o mês do início do período (nas datas escolhidas, o mês da primeira). */
export const exportFilename = (period: { from: string }) => `gestao-${period.from.slice(0, 7)}.csv`;
