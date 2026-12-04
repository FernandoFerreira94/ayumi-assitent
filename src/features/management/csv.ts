// Planilha da Gestão (Exportar): uma linha por profissional, no formato do Excel brasileiro.
import { toCsvGrid } from "@/features/salon/export-csv";
import type { ManagementView, ProRow } from "./load";
import { BOND_LABEL } from "./ui/Stat";

const HEADER = [
  "Profissional",
  "Vínculo",
  "Atendimentos",
  "Ocupação (%)",
  "Faltas (%)",
  "Recebido (R$)",
  "Parte da profissional (R$)",
  "Acerto (R$)",
  "Situação",
];

/** 284800 → "2848,00": sem separador de milhar, para a planilha somar a coluna. Null fica vazio. */
const money = (cents: number | null) => (cents == null ? null : (cents / 100).toFixed(2).replace(".", ","));

/** Acerto sem sinal: o lado vai na coluna Situação ("a pagar" a ela, "a receber" dela; saldo zero, vazio). */
function settlement(p: ProRow): [string | null, string | null] {
  if (p.balanceCents == null) return [null, null];
  const side =
    p.balanceCents === 0 || !p.direction ? null : p.direction === "pay_professional" ? "a pagar" : "a receber";
  return [money(Math.abs(p.balanceCents)), side];
}

/**
 * CSV da Gestão (separador ";", BOM UTF-8). Os valores em R$ vêm do loader, que já manda null para quem não pode
 * ver. `professionalId`: só a linha dela (id desconhecido, só o cabeçalho).
 */
export function toCsv(view: ManagementView, professionalId?: string): string {
  const pros = professionalId ? view.pros.filter((p) => p.professionalId === professionalId) : view.pros;
  return toCsvGrid([
    HEADER,
    ...pros.map((p) => [
      p.name,
      p.isOwner ? "Responsável" : BOND_LABEL[p.bond],
      p.appointments,
      p.occupancyPct,
      p.noShowPct,
      money(p.receivedCents),
      money(p.shareCents),
      ...settlement(p),
    ]),
  ]);
}

/** "gestao-2026-11.csv": o mês do início do período (nas datas escolhidas, o mês da primeira). */
export const exportFilename = (period: { from: string }) => `gestao-${period.from.slice(0, 7)}.csv`;
