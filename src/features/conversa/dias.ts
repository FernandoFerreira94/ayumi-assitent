import { weekOf } from "@/features/appointments/agenda-grid";
import { addDays, formatDayMonth, formatTime, todayStr } from "@/lib/dates";

const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const meioDia = (d: string) => new Date(`${d}T12:00:00-03:00`);
const nomeDe = (d: string) => SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]!;
const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const perto = (d: string, hoje: string) =>
  d === hoje ? "hoje" : d === addDays(hoje, 1) ? "amanhã" : d === addDays(hoje, -1) ? "ontem" : null;

export const ddmm = (d: string) => formatDayMonth(meioDia(d));
/** "hoje", "sexta (08/01)" */
export const nomeDia = (d: string, hoje: string) => perto(d, hoje) ?? `${nomeDe(d)} (${ddmm(d)})`;
/** As duas formas que as falas usam: no começo da frase e no meio. */
export const dizDia = (d: string, hoje: string) => {
  const p = perto(d, hoje);
  const no = p ?? `${/^(domingo|sábado)$/.test(nomeDe(d)) ? "no" : "na"} ${nomeDia(d, hoje)}`;
  return { dia: maiuscula(nomeDia(d, hoje)), diaMin: no };
};
/** O primeiro dia do período que termina hoje, na mesma semana das outras telas. */
export const inicioDe = (periodo: "semana" | "mes", hoje: string) => (periodo === "mes" ? `${hoje.slice(0, 7)}-01` : weekOf(hoje)[0]!);
/** "1h30", "45 min" */
export const duracao = (min: number) => (min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`);
/** "daqui a 40 min, às 14:00", "amanhã às 09:00" */
export function quandoE(d: Date, now: Date, hora: string): string {
  const min = Math.round((d.getTime() - now.getTime()) / 60_000);
  if (min >= 0 && min <= 180) return min < 2 ? "agora" : `daqui a ${duracao(min)}, às ${hora}`;
  return `${nomeDia(todayStr(d), todayStr(now))} às ${hora}`;
}
/** "hoje às 07:05", "ontem às 18:40", "sexta (08/01) às 09:00" */
export const desdeQuando = (d: Date, now: Date) => `${nomeDia(todayStr(d), todayStr(now))} às ${formatTime(d)}`;
