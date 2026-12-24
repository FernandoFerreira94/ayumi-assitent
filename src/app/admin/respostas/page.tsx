import type { Metadata } from "next";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { AdminBlock, AdminCount, adminRow, adminRows } from "@/features/admin/ui/AdminBlock";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { KpiCard, KpiGrid } from "@/features/admin/ui/KpiCard";
import { fmtShort } from "@/features/admin/ui/format";
import { listUnclear } from "@/features/messaging/unclear-admin";
import type { UnclearGroup } from "@/features/messaging/unclear-rules";
import { UnclearLabelButtons } from "@/features/messaging/ui/UnclearLabelButtons";

export const metadata: Metadata = { title: "Respostas" };

const DECISION_TEXT = {
  alerted: "Avisou o responsável",
  silent: "Ficou em silêncio",
  guess: "Avisou o responsável (palpite)",
  ambiguous: "Mais de um horário aberto",
} as const;

const INTENT_TEXT: Record<string, string> = {
  confirm: "confirmar",
  cancel: "cancelar",
  reschedule: "remarcar",
  late: "atraso",
  other: "outro",
};

/**
 * Respostas que o sistema não entendeu (até 12 h depois da pergunta, curtas). Só o texto e o salão: sem telefone
 * nem nome. O rótulo vira exemplo e caso de teste; nada treina modelo. Apaga sozinho em 90 dias.
 */
export default async function AdminUnclearPage() {
  const { userId } = await requireAdmin();
  await logAdminAccess({ userId, action: "view_unclear" });
  const groups = await listUnclear();
  const total = groups.reduce((n, g) => n + g.count, 0);
  const open = groups.filter((g) => !g.label);
  const done = groups.filter((g) => g.label);

  return (
    <AdminShell
      title="Respostas"
      subtitle="O que os clientes responderam e o sistema não entendeu (últimos 90 dias)"
      icon="message"
      tint="teal"
    >
      <div className="grid grid-cols-1 gap-4">
        <AdminBlock id="resp-resumo" title="Resumo" icon="forecast" tint="teal">
          <KpiGrid>
            <KpiCard label="Mensagens" value={String(total)} note={`${groups.length} jeitos diferentes`} />
            <KpiCard tone={open.length ? "wait" : "ok"} label="Sem rótulo" value={String(open.length)} note="grupos para analisar" />
          </KpiGrid>
        </AdminBlock>
        <AdminBlock id="resp-abertas" title="Para analisar" icon="alert" tint="orange" aside={open.length ? <AdminCount n={open.length} tone="wait" /> : null}>
          {open.length === 0 ? (
            <p className="p-4 font-semibold text-muted">Nenhuma resposta para analisar.</p>
          ) : (
            <Groups items={open} />
          )}
        </AdminBlock>
        {done.length ? (
          <AdminBlock id="resp-feitas" title="Já analisadas" icon="checkCircle" tint="green" aside={<AdminCount n={done.length} tone="ok" />}>
            <Groups items={done} />
          </AdminBlock>
        ) : null}
      </div>
    </AdminShell>
  );
}

function Groups({ items }: { items: UnclearGroup[] }) {
  return (
    <ul className={adminRows}>
      {items.map((g) => (
        <li key={g.pattern} className={`grid gap-3 ${adminRow}`}>
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 max-w-prose whitespace-pre-wrap break-words text-base font-semibold">“{g.example}”</p>
            <span className="shrink-0 rounded-full bg-primary/10 px-2.5 text-lg font-bold text-primary tabular-nums">{g.count}×</span>
          </div>
          <p className="text-sm font-semibold text-muted">
            {DECISION_TEXT[g.decision]}
            {g.aiIntent ? ` · IA achou: ${INTENT_TEXT[g.aiIntent] ?? g.aiIntent}` : ""} · {g.salons.join(", ")} · última em{" "}
            {fmtShort(g.last)}
          </p>
          <UnclearLabelButtons ids={g.ids} current={g.label} />
        </li>
      ))}
    </ul>
  );
}
