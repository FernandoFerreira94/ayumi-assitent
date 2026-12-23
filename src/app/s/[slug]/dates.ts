// Datas "YYYY-MM-DD" são do calendário do estabelecimento: UTC ao meio-dia evita qualquer virada de dia
export const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

const asDate = (date: string) => new Date(`${date}T12:00:00Z`);

export const weekdayLong = (date: string) => {
  const w = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", weekday: "long" }).format(asDate(date)).replace("-feira", "");
  return w.charAt(0).toUpperCase() + w.slice(1);
};
export const weekdayShort = (date: string) => WEEKDAYS[asDate(date).getUTCDay()].toLowerCase();
export const monthLong = (date: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC", month: "long" }).format(asDate(date));
export const dayMonth = (date: string) => date.slice(8, 10) + "/" + date.slice(5, 7);
/** "14:00" → "14h"; "14:30" → "14h30". */
export const hourLabel = (time: string) => (time.endsWith(":00") ? `${Number(time.slice(0, 2))}h` : `${Number(time.slice(0, 2))}h${time.slice(3)}`);
export const when = (date: string, time: string) => `${weekdayLong(date)}, ${dayMonth(date)} às ${hourLabel(time)}`;
/** "ter, 29/12 às 10:30": forma curta, para a situação do horário e o texto do WhatsApp. */
export const shortWhen = (date: string, time: string) => `${weekdayShort(date)}, ${dayMonth(date)} às ${time}`;

/** Conversa no WhatsApp com o texto pronto; sem telefone cadastrado não há link. */
export function whatsappLink(phone: string | null, text: string): string | null {
  const digits = phone?.replace(/\D/g, "");
  return digits ? `https://wa.me/${digits}?text=${encodeURIComponent(text)}` : null;
}
