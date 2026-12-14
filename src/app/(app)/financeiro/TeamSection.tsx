import * as Sentry from "@sentry/nextjs";
import { loadTeamFinance } from "@/features/finance/team/load";
import { TeamError } from "@/features/finance/team/ui/TeamError";
import { TeamTab } from "@/features/finance/team/ui/TeamTab";

/** Busca os números da aba Equipe; falhar aqui não derruba o Financeiro (a aba Despesas continua). */
export async function TeamSection({
  me,
  month,
  initialPro,
}: {
  me: { tenantId: string; role: string };
  month: string;
  initialPro: string | null;
}) {
  const view = await loadTeamFinance(me, month).catch((error: unknown) => {
    Sentry.captureException(error);
    return null;
  });
  return view ? <TeamTab view={view} initialPro={initialPro} /> : <TeamError />;
}

/** Esqueleto na forma da lista e do painel, para a tela não pular quando os números chegam. */
export function TeamSkeleton() {
  const block = "glass rounded-[1.75rem] motion-safe:animate-pulse";
  return (
    <div role="status" aria-label="Carregando" className="grid grid-cols-1 gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
      <div className={`${block} h-64 max-lg:order-2`} />
      <div className={`${block} h-48`} />
    </div>
  );
}
