/** Uso real do produto por salão (não depende da cobrança). Só números: nenhum dado de cliente final. */
export type UsageRow = {
  tenantId: string;
  salonName: string;
  ownerName: string | null;
  /** Plano da conta (0079). Só o admin muda (`account-plan-actions.ts`). */
  plan: "individual" | "empresa";
  createdAt: Date;
  lastSeenAt: Date | null;
  whatsapp: boolean;
  clients: number;
  /** Agendamentos marcados para o mês (São Paulo, pela data marcada), sem cancelados. Mesma conta da Visão geral. */
  apptsMonth: number;
  /** Agendamentos criados (feitos) no mês, sem cancelados, seja qual for a data marcada. */
  apptsCreatedMonth: number;
  /** Enviadas pelo sistema no mês: sem as digitadas no celular e sem as que falharam. */
  systemMsgsMonth: number;
  /** Digitadas pela dona no celular (eco do WhatsApp): fora da conta do sistema. */
  phoneMsgsMonth: number;
  failedMsgsMonth: number;
  msgsInMonth: number;
};

export type UsageSummary = {
  salons: number;
  active7: number;
  whatsapp: number;
  apptsMonth: number;
  apptsCreatedMonth: number;
  systemMsgsMonth: number;
  phoneMsgsMonth: number;
  /** Mensagens do sistema por salão ativo no mês (base para medir custo por salão). */
  msgsPerActive: number | null;
};

const DAY = 86_400_000;

/** Totais da tela Uso (puro, testável). */
export function summarizeUsage(rows: UsageRow[], now: Date): UsageSummary {
  const active = rows.filter((r) => r.lastSeenAt && now.getTime() - r.lastSeenAt.getTime() <= 7 * DAY);
  const sum = (pick: (r: UsageRow) => number, list = rows) => list.reduce((s, r) => s + pick(r), 0);
  return {
    salons: rows.length,
    active7: active.length,
    whatsapp: rows.filter((r) => r.whatsapp).length,
    apptsMonth: sum((r) => r.apptsMonth),
    apptsCreatedMonth: sum((r) => r.apptsCreatedMonth),
    systemMsgsMonth: sum((r) => r.systemMsgsMonth),
    phoneMsgsMonth: sum((r) => r.phoneMsgsMonth),
    msgsPerActive: active.length ? Math.round(sum((r) => r.systemMsgsMonth, active) / active.length) : null,
  };
}

/** Nome do plano na lista do /admin. */
export const planLabel = (plan: UsageRow["plan"]) => (plan === "empresa" ? "Empresa" : "Individual");
