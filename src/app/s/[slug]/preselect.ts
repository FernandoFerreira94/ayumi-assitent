const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `?servico=<id>&dia=YYYY-MM-DD&hora=HH:MM` (convite do WhatsApp): só aceita o formato certo; a disponibilidade quem confere é a tela. */
export function parsePreselect(q: Record<string, string | string[] | undefined>) {
  const one = (k: string) => (typeof q[k] === "string" ? (q[k] as string) : "");
  const [servico, dia, hora] = [one("servico"), one("dia"), one("hora")];
  return UUID.test(servico) && /^\d{4}-\d{2}-\d{2}$/.test(dia) && /^\d{2}:\d{2}$/.test(hora) ? { serviceId: servico, date: dia, time: hora } : null;
}
