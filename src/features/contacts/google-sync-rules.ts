/**
 * Regra do vínculo com os contatos do Google (sem banco, sem rede).
 * `google_name`/`google_phone` guardam o último valor visto no Google: se o Bubbly ainda tem esse valor, ninguém
 * mexeu aqui e a mudança do Google entra sozinha; se a dona editou no Bubbly, só avisa e ela decide.
 */

/** Contato da People API; `phones` já em E.164 (inválidos descartados). */
export type GPerson = { id: string; name: string; phones: string[] };
export type LocalClient = {
  id: string;
  name: string;
  phone: string | null;
  googleId: string | null;
  googleName: string | null;
  googlePhone: string | null;
};
export type Patch = {
  clientId: string;
  set: { name?: string; phone?: string; googleId?: string; googleName?: string; googlePhone?: string };
};
export type Warning = {
  clientId: string;
  /** Nome atual no Bubbly, para a dona saber de quem é o aviso */
  client: string;
  googleId: string;
  name: { from: string; to: string } | null;
  phone: { from: string | null; to: string } | null;
};
export type Diff = { patches: Patch[]; warnings: Warning[]; autoUpdated: number };

export function diffGoogle(clients: LocalClient[], people: GPerson[]): Diff {
  const byId = new Map(people.map((p) => [p.id, p]));
  // Um contato do Google liga a uma cliente só (o índice único no banco garante o mesmo)
  const taken = new Set(clients.flatMap((c) => (c.googleId ? [c.googleId] : [])));
  // Telefone é único por estúdio: nunca dar a uma cliente o número de outra
  const phoneOwner = new Map(clients.flatMap((c) => (c.phone ? [[c.phone, c.id] as const] : [])));
  const out: Diff = { patches: [], warnings: [], autoUpdated: 0 };

  for (const c of clients) {
    const set: Patch["set"] = {};
    const warn: Warning = { clientId: c.id, client: c.name, googleId: "", name: null, phone: null };
    let auto = false;

    if (c.googleId) {
      const p = byId.get(c.googleId);
      if (!p) continue; // apagado no Google: deixa como está
      warn.googleId = p.id;
      if (p.name !== c.googleName) {
        if (c.name === p.name) set.googleName = p.name;
        else if (c.googleName !== null && c.name === c.googleName) {
          set.name = p.name;
          set.googleName = p.name;
          auto = true;
        } else warn.name = { from: c.name, to: p.name };
      }
      if (c.phone && p.phones.includes(c.phone)) {
        if (c.googlePhone !== c.phone) set.googlePhone = c.phone;
      } else {
        const to = p.phones[0];
        const owner = to ? phoneOwner.get(to) : undefined;
        if (to && to !== c.googlePhone && (!owner || owner === c.id)) {
          if (c.phone === c.googlePhone) {
            set.phone = to;
            set.googlePhone = to;
            if (c.phone) phoneOwner.delete(c.phone);
            phoneOwner.set(to, c.id);
            auto = true;
          } else warn.phone = { from: c.phone, to };
        }
      }
    } else {
      const phone = c.phone;
      if (!phone) continue;
      const p = people.find((x) => !taken.has(x.id) && x.phones.includes(phone));
      if (!p) continue;
      taken.add(p.id);
      warn.googleId = p.id;
      set.googleId = p.id;
      set.googlePhone = phone;
      // Sem histórico, nome diferente pode ser edição da dona: na primeira vez sempre pergunta
      if (c.name === p.name) set.googleName = p.name;
      else warn.name = { from: c.name, to: p.name };
    }

    if (Object.keys(set).length > 0) out.patches.push({ clientId: c.id, set });
    if (warn.name || warn.phone) out.warnings.push(warn);
    if (auto) out.autoUpdated++;
  }
  return out;
}
