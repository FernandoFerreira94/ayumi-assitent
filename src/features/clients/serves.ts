/** Quem atende cada cliente: regra pura, calculada dos agendamentos e de quem cadastrou. */

export type ServeRow = { clientId: string; professionalId: string; done: number; lastAt: Date };
export type ProInfo = { id: string; name: string; color: string | null; active: boolean };
export type Serve = { professionalId: string; name: string; color: string | null; done: number; onlyCreated: boolean };

export const firstName = (display: string): string => display.trim().split(/\s+/)[0] || "?";

/** `rows` são as linhas de um único cliente. Profissional fora do salão é descartada. */
export function whoServes(rows: ServeRow[], createdBy: string | null, pros: Map<string, ProInfo>): Serve[] {
  const serve = (p: ProInfo, done: number, onlyCreated: boolean): Serve => ({
    professionalId: p.id,
    name: firstName(p.name),
    color: p.color,
    done,
    onlyCreated,
  });
  const list = [...rows]
    .sort((a, b) => b.done - a.done || b.lastAt.getTime() - a.lastAt.getTime())
    .flatMap((r) => {
      const p = pros.get(r.professionalId);
      return p ? [serve(p, r.done, false)] : [];
    });
  const creator = createdBy ? pros.get(createdBy) : undefined;
  if (creator && !list.some((s) => s.professionalId === creator.id)) list.push(serve(creator, 0, true));
  return list;
}

export function servesLabel(list: Pick<Serve, "name">[]): string {
  const [a, b] = list;
  if (!a) return "Sem profissional ainda";
  if (!b) return `Com ${a.name}`;
  if (list.length === 2) return `${a.name} e ${b.name}`;
  return `${a.name}, ${b.name} +${list.length - 2}`;
}
