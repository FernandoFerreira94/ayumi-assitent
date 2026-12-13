// Textos do saldo do pacote (puros, sem banco): seguros para o navegador.

const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const hourLabel = (t: string) => (t.slice(3, 5) === "00" ? `${Number(t.slice(0, 2))}h` : `${Number(t.slice(0, 2))}h${t.slice(3, 5)}`);

/** Saldo do pacote para a dona mandar à cliente; ela revisa e envia (nada sai sozinho). */
export function packageBalanceText(p: {
  firstName: string;
  packageName: string;
  used: number;
  total: number;
  expiresOn: string | null;
  next: { date: string; time: string } | null;
}): string {
  const head = `${p.firstName}, seu pacote ${p.packageName}:`;
  if (p.used >= p.total) return `${head} todas as ${p.total} sessões foram usadas.`;
  let text = `${head} ${p.used} de ${p.total} sessões usadas, restam ${p.total - p.used}.`;
  if (p.expiresOn) text += ` Vale até ${dm(p.expiresOn)}.`;
  if (p.next) text += ` Próxima sessão: ${dm(p.next.date)} às ${hourLabel(p.next.time)}.`;
  return text;
}

/** Lembrete de sessões que sobraram (também usado no aviso automático). */
export function packageNudgeText(p: {
  firstName: string;
  packageName: string;
  left: number;
  expiresOn: string | null;
}): string {
  const sessions = p.left === 1 ? "1 sessão" : `${p.left} sessões`;
  const until = p.expiresOn ? `, ${p.left === 1 ? "válida" : "válidas"} até ${dm(p.expiresOn)}` : "";
  return `${p.firstName}, você ainda tem ${sessions} de ${p.packageName} com a gente${until}. Quer marcar? 💜`;
}
