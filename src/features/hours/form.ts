/** Leitura do formulário de expediente (servidor e folha "Novo profissional" usam a mesma regra). */
import { fail, ok, type ActionResult } from "@/lib/errors";
import type { Day } from "./slots";

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function weekFromForm(fd: FormData): ActionResult<Day[]> {
  // Pausa única para todos os dias abertos (o banco guarda por dia, para no futuro variar)
  const pauseOn = fd.get("break-on") === "on";
  const breakStart = String(fd.get("break-start") ?? "");
  const breakEnd = String(fd.get("break-end") ?? "");
  if (pauseOn && (!HHMM.test(breakStart) || !HHMM.test(breakEnd) || breakEnd <= breakStart))
    return fail("VALIDATION", "break");
  const week: Day[] = [];
  for (let i = 0; i < 7; i++) {
    if (fd.get(`open-${i}`) !== "on") {
      week.push(null);
      continue;
    }
    const opens = String(fd.get(`opens-${i}`) ?? "");
    const closes = String(fd.get(`closes-${i}`) ?? "");
    if (!HHMM.test(opens) || !HHMM.test(closes) || closes <= opens) return fail("VALIDATION", String(i));
    // Pausa fora do expediente desse dia é ignorada nele (ex.: sábado que fecha 12:00)
    const fits = pauseOn && breakStart >= opens && breakEnd <= closes;
    week.push({ opens, closes, breakStart: fits ? breakStart : null, breakEnd: fits ? breakEnd : null });
  }
  return ok(week);
}
