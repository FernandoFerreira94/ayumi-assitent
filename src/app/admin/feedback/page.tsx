import type { Metadata } from "next";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { AdminBlock, AdminCount, adminRow, adminRows } from "@/features/admin/ui/AdminBlock";
import { AdminShell } from "@/features/admin/ui/AdminShell";
import { KpiCard, KpiGrid } from "@/features/admin/ui/KpiCard";
import { fmtShort } from "@/features/admin/ui/format";
import { FEEDBACK_QUESTIONS, summarizeFeedback } from "@/features/launch/feedback";
import { listLaunchFeedback } from "@/features/launch/feedback-admin";

export const metadata: Metadata = { title: "Feedback" };

/** Respostas do cartão de feedback do lançamento (Painel, depois de 7 dias de estúdio). Só o texto, a nota e o salão. */
export default async function AdminFeedbackPage() {
  const { userId } = await requireAdmin();
  await logAdminAccess({ userId, action: "view_feedback" });
  const rows = await listLaunchFeedback();
  const s = summarizeFeedback(rows);
  const answers = rows.filter((r) => !r.skipped);

  return (
    <AdminShell title="Feedback" subtitle="O que os estabelecimentos acham do Bubbly no lançamento" icon="sparkles" tint="lavender">
      <div className="grid grid-cols-1 gap-4">
        <AdminBlock id="fb-resumo" title="Resumo" icon="forecast" tint="teal">
          <KpiGrid className="md:grid-cols-3">
            <KpiCard label="Respostas" value={String(s.answered)} note={`${s.skipped} preferiram pular`} />
            <KpiCard label="Nota média" value={s.average === null ? "—" : s.average.toLocaleString("pt-BR")} note="de 0 a 10" />
            <KpiCard
              tone={s.nps === null ? undefined : s.nps >= 30 ? "ok" : "wait"}
              label="NPS"
              value={s.nps === null ? "—" : String(s.nps)}
              note="% de 9–10 menos % de 0–6"
            />
          </KpiGrid>
        </AdminBlock>
        <AdminBlock id="fb-respostas" title="Das mais novas" icon="message" tint="pink" aside={answers.length ? <AdminCount n={answers.length} /> : null}>
          {answers.length === 0 ? (
            <p className="p-4 font-semibold text-muted">Nenhuma resposta por enquanto.</p>
          ) : (
            <ul className={adminRows}>
              {answers.map((r, i) => (
                <li key={`${r.createdAt.getTime()}-${i}`} className={`grid gap-2 ${adminRow}`}>
                  <div className="flex items-start justify-between gap-2">
                    <p className="min-w-0 break-words font-bold">
                      {r.salon}
                      <span className="block text-sm font-semibold text-muted">{fmtShort(r.createdAt)}</span>
                    </p>
                    <span className="shrink-0 rounded-full bg-primary/10 px-2.5 text-lg font-bold text-primary tabular-nums">
                      {r.score}
                      <span className="sr-only"> de 10</span>
                    </span>
                  </div>
                  <dl className="grid gap-2">
                    <div>
                      <dt className="text-xs font-bold uppercase tracking-wide text-muted">{FEEDBACK_QUESTIONS.helps}</dt>
                      <dd className="max-w-prose whitespace-pre-wrap break-words font-semibold">{r.helps ?? "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-xs font-bold uppercase tracking-wide text-muted">{FEEDBACK_QUESTIONS.missing}</dt>
                      <dd className="max-w-prose whitespace-pre-wrap break-words font-semibold">{r.missing ?? "—"}</dd>
                    </div>
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </AdminBlock>
      </div>
    </AdminShell>
  );
}
