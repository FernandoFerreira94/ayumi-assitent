const SP = "America/Sao_Paulo";
const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: SP }).format(d);

/** "Sexta, 05/12 às 14:00" e o "Até sexta" da confirmação, no fuso do estabelecimento. */
export function slotLong(startsAt: Date, now: Date): { whenLong: string; untilLabel: string } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: SP,
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    })
      .formatToParts(startsAt)
      .map((x) => [x.type, x.value]),
  );
  const wd = (p.weekday ?? "").replace(/-feira$/, "");
  const date = `${p.day}/${p.month}`;
  const whenLong = `${wd.charAt(0).toUpperCase()}${wd.slice(1)}, ${date} às ${p.hour}:${p.minute}`;
  const days = Math.round((Date.parse(dayKey(startsAt)) - Date.parse(dayKey(now))) / 86_400_000);
  const untilLabel = days <= 0 ? "mais tarde" : days === 1 ? "amanhã" : days < 7 ? wd : `dia ${date}`;
  return { whenLong, untilLabel };
}
