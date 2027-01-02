"use server";

import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, withTenant } from "@/db/client";
import { haikuModel } from "@/features/ai/haiku";
import { duetEnabled } from "@/features/duet/flag";
import { listBookable } from "@/features/services/core";
import { loadAgendaScope } from "@/features/team/agenda-scope-server";
import { isDateStr, todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { isTenantReadOnly, requireTenant } from "@/lib/tenant";
import { conversaFakeModel } from "./e2e-model";
import { fala } from "./falas";
import { lerComHaiku } from "./haiku";
import { ler } from "./leitor";
import { podeLer, registrar, ritmo } from "./limite";
import { abrir, resolver } from "./resolver";
import { INTENCOES, type Leitura, type Memoria, type Resposta } from "./tipos";

const curto = (max: number) => z.string().trim().min(1).max(max);
const memoriaInput = z.object({
  intencao: z.enum(INTENCOES).optional(),
  campos: z.object({
    cliente: curto(80).optional(),
    servicos: z.array(z.uuid()).max(8).optional(),
    dia: z.string().refine(isDateStr).optional(),
    hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    turno: z.enum(["manha", "tarde", "noite"]).optional(),
    valor: z.number().int().positive().max(99_999_999).optional(),
    descricao: curto(120).optional(),
    periodo: z.enum(["dia", "semana", "mes"]).optional(),
    tela: z.string().regex(/^\/[a-z/-]{1,60}$/).optional(),
    telefone: z.string().regex(/^\d{8,13}$/).optional(),
  }),
  clienteId: z.uuid().optional(),
  falta: z.enum(["cliente", "servico", "dia", "hora", "valor", "descricao"]).optional(),
  ultimaFala: z.string().max(300).optional(),
});
const falasInput = z.array(z.object({ eu: z.boolean(), texto: z.string().max(400) })).max(12);

const quem = async () => {
  const me = await requireTenant();
  if (!duetEnabled(me.userId)) return null;
  const [scope, soConsulta, [m]] = await Promise.all([
    loadAgendaScope(me),
    isTenantReadOnly(me.tenantId),
    getDb().execute<{ mascot_formal: boolean }>(sql`select mascot_formal from memberships where user_id = ${me.userId}`),
  ]);
  return { me, scope, soConsulta, formal: m?.mascot_formal ?? false };
};

/** Lê, responde e devolve o cartão. Nada é gravado aqui além do gasto da leitura por IA. */
export async function conversar(texto: string, memoria: unknown, falas: unknown): Promise<ActionResult<Resposta>> {
  const t = curto(400).safeParse(texto);
  const m = memoriaInput.safeParse(memoria);
  const f = falasInput.safeParse(falas);
  if (!t.success || !f.success) return fail("VALIDATION");
  const q = await quem();
  if (!q) return fail("FORBIDDEN");
  const now = new Date();
  // Guardado velho ou mexido no aparelho: começa a conversa do zero em vez de travar
  const mem: Memoria = m.success ? m.data : { campos: {} };
  const vez = f.data.length + Math.floor(now.getTime() / 7000);
  if (!ritmo(q.me.userId, now.getTime()))
    return ok({ falas: [fala("devagar", {}, vez, mem.ultimaFala, q.formal)], cara: { mood: "tonto" }, sugestoes: [], memoria: mem });
  try {
    const servicos = await withTenant(q.me.tenantId, (tx) => listBookable(tx));
    const ctx = { hoje: todayStr(now), memoria: mem, servicos };
    // Tocou num dos nomes do cartão: o pedido é o mesmo de antes, agora com a pessoa certa
    const escolheu = mem.falta === "cliente" && mem.clienteId && mem.intencao;
    let leitura: Leitura = escolheu ? { intencao: mem.intencao!, campos: mem.campos, certeza: "alta", fonte: "codigo" } : ler(t.data, ctx);
    const modelo = conversaFakeModel() ?? haikuModel();
    if (leitura.certeza === "baixa" && (await podeLer(q.me.tenantId, now))) {
      const r = await lerComHaiku({ texto: t.data, falas: f.data, ctx, modelo });
      if (r.uso) await registrar(q.me.tenantId, r.leitura?.intencao ?? "falhou", r.uso).catch(() => {});
      if (r.leitura) leitura = r.leitura;
    }
    return ok(await resolver({ ...q, leitura, memoria: mem, now, vez, texto: t.data }));
  } catch {
    return fail("UNKNOWN");
  }
}

export async function abertura(): Promise<ActionResult<Resposta>> {
  const q = await quem();
  if (!q) return fail("FORBIDDEN");
  const now = new Date();
  try {
    return ok(await abrir({ ...q, now, vez: Math.floor(now.getTime() / 7000) }));
  } catch {
    return fail("UNKNOWN");
  }
}
