// Job diário das frases do mês: gera o que falta e avisa o dono; perto da virada, lembra uma vez de aprovar.
// Log só com mês, tokens e custo.
import "server-only";
import type { notifyOwner } from "@/features/admin/notify-owner";
import { addDays } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { GenerateError, type generateMonth } from "./generate";
import { monthName } from "./month-name";
import { claimMonth, claimReminder, failMonth, greetDates, saveDraft, targetMonth } from "./months";

const REMIND_DAYS_BEFORE = 2;

export async function runNoticeMonth(deps: {
  today: string;
  generate: typeof generateMonth;
  notify: typeof notifyOwner;
}): Promise<"generated" | "reminded" | "failed" | "idle"> {
  const month = targetMonth(deps.today);
  const alert = async (title: string, body: string) => {
    const { ntfy, pushed } = await deps.notify({ title, body, url: "/admin/frases" });
    if (!ntfy && !pushed) log("warn", "notice_month_alert_unsent", { month });
  };

  if (await claimMonth(month, { onlyMissing: true })) {
    try {
      const { phrases, usage } = await deps.generate({ month, dates: greetDates(month) });
      await saveDraft(month, phrases, usage);
      log("info", "notice_month_generated", { month, ...usage });
    } catch (e) {
      const spent = e instanceof GenerateError ? e : null;
      log("warn", "notice_month_failed", { month, ...spent?.usage, ...errCode(spent?.cause ?? e) });
      await failMonth(month, spent?.usage);
      return "failed";
    }
    await alert(`Frases de ${monthName(month)} prontas`, "Toque para ler e aprovar.");
    return "generated";
  }

  const start = `${month}-01`;
  const turningSoon = deps.today < start && deps.today >= addDays(start, -REMIND_DAYS_BEFORE);
  if (!turningSoon || !(await claimReminder(month))) return "idle";
  await alert(
    `Falta aprovar as frases de ${monthName(month)}`,
    "Sem aprovação, o mês começa com as frases fixas.",
  );
  return "reminded";
}
