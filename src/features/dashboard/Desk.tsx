import { Skeleton } from "@/components/ui/Skeleton";
import { errCode, log } from "@/lib/log";
import { loadDashboard, type Dashboard } from "./data";
import { DeskError } from "./DeskError";
import { MiniMonth } from "./MiniMonth";
import { NextClient } from "./NextClient";
import { PeriodCards } from "./PeriodCards";
import { PendingCard, ReturnsCard, ShortcutsCard, SlotsCard } from "./SideCards";
import { WeekGlance } from "./WeekGlance";

/**
 * Caixas do Painel que só aparecem no tablet/desktop. Cada uma é um componente do servidor separado
 * (entram em lugares diferentes da grade); `loadDashboard` tem `cache`, então o banco é lido uma vez.
 */
/** `professionalId`: login de profissional (só a agenda dela, sem dinheiro do salão). `seeMoney` false: gerente. */
type P = { tenantId: string; date: string; professionalId?: string; seeMoney?: boolean };

/** Lê os dados; se falhar, a caixa mostra o erro com "Tentar de novo" e o resto do Painel segue. */
async function load({ tenantId, date, professionalId, seeMoney = true }: P): Promise<Dashboard | null> {
  try {
    return await loadDashboard(tenantId, date, professionalId, seeMoney);
  } catch (e) {
    log("error", "painel: falha ao carregar caixas do desktop", errCode(e));
    return null;
  }
}

export async function DeskKpis(p: P) {
  const d = await load(p);
  if (!d) return <DeskError what="os números" />;
  // Profissional e gerente: sem os nÃºmeros do salÃ£o
  if (!d.week || !d.month) return null;
  return <PeriodCards week={d.week} month={d.month} confirm={d.confirm} goal={d.goal} />;
}

export async function DeskNext(p: P) {
  const d = await load(p);
  if (!d) return <DeskError what="o próximo cliente" />;
  return <NextClient next={d.next} isToday={p.date === d.today} />;
}

export async function DeskWeek(p: P) {
  const d = await load(p);
  if (!d) return <DeskError what="a semana" />;
  return <WeekGlance week={d.viewWeek} date={p.date} today={d.today} />;
}

export async function DeskSide({
  team,
  block,
  ...p
}: P & { team?: Parameters<typeof MiniMonth>[0]["team"]; block?: Parameters<typeof ShortcutsCard>[0]["block"] }) {
  const d = await load(p);
  if (!d) return <DeskError what="o resumo" />;
  return (
    <>
      <MiniMonth key={p.date} date={p.date} today={d.today} initialYear={d.year} closedDays={d.closedDays} team={team} />
      <PendingCard pend={d.pend} />
      <ReturnsCard due={d.due} />
      <SlotsCard slots={d.slots} />
      <ShortcutsCard today={d.today} block={{ ...block, week: d.hours }} />
    </>
  );
}

/** Carregando de uma caixa, com a mesma altura aproximada da pronta. */
export function BoxSkeleton({ h = "h-32" }: { h?: string }) {
  return <Skeleton className={`${h} w-full rounded-[1.75rem]`} />;
}
