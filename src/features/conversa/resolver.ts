import "server-only";
import { withTenant, type Tx } from "@/db/client";
import { listDay, ownerMoneyRows } from "@/features/appointments/core";
import { countPendencias, listPendencias } from "@/features/appointments/pendencias";
import { listBirthdays } from "@/features/clients/birthday";
import { clientSummary, listDueReturns, searchClients, type ClientListRow } from "@/features/clients/core";
import { scopeFor } from "@/features/clients/scope";
import { categoryLabel } from "@/features/finance/expenses";
import { summarize } from "@/features/finance/summary";
import { connectedProfessionalIds } from "@/features/google/server";
import { getHours } from "@/features/hours/core";
import { loadBusy, loadFreeSlots } from "@/features/hours/free";
import { fitsAt, weekdayOf } from "@/features/hours/slots";
import { loadRecentActions } from "@/features/recent-actions/store";
import { salesTotals } from "@/features/sales/core";
import { CATALOG } from "@/features/search/catalog";
import { searchCatalog } from "@/features/search/match";
import { bookableFor } from "@/features/services/team-core";
import { canOpenPath, canSeeDayMoney } from "@/features/team/access";
import type { AgendaScope } from "@/features/team/agenda-scope";
import { canAs, ownAgendaId, type Actor } from "@/features/team/permissions";
import { addDays, dayRange, formatBRL, formatTime, greeting, toInstant, todayStr } from "@/lib/dates";
import { firstName } from "@/lib/names";
import { phoneLabel, toClientE164 } from "@/lib/phone";
import { acharPessoa, categoriaDe } from "./achar";
import { ddmm, dizDia, inicioDe, nomeDia, quandoE } from "./dias";
import { fala, type ChaveFala } from "./falas";
import type { Campos, Cara, Cartao, Falta, ItemAgenda, Leitura, Memoria, Resposta } from "./tipos";

/**
 * Responde o pedido já lido, com dado real. Só lê o banco: quem grava é o botão do cartão, pela ação de sempre do app.
 * Cada consulta já sai no recorte da pessoa (`own`, `scopeId`), as mesmas regras das telas.
 */
export type Pedido = {
  me: Actor & { tenantId: string; userId: string; userName?: string | null };
  scope: AgendaScope;
  leitura: Leitura;
  memoria: Memoria;
  now: Date;
  vez: number;
  texto: string;
  soConsulta?: boolean;
  formal?: boolean;
};
type Linha = Awaited<ReturnType<typeof listDay>>[number];
type Ctx = Pedido & { tx: Tx; hoje: string; own: string | undefined; c: Campos; diz: (k: ChaveFala, v?: Record<string, string | number>) => string };
type Parcial = { falas: string[]; cartao?: Cartao; cara?: Cara; sugestoes?: string[]; campos?: Campos; clienteId?: string; falta?: Falta; esquece?: boolean };

const ITENS = 6;
export const BASICAS = ["Como está meu dia?", "Horários livres", "Quanto entrou hoje?", "O que está pendente?"];
const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;
const atendimentos = (q: number) => n(q, "atendimento", "atendimentos");
const TURNO = { manha: ["00:00", "12:00"], tarde: ["12:00", "18:00"], noite: ["18:00", "24:00"] } as const;
const noTurno = (hora: string, t: Campos["turno"]) => !t || (hora >= TURNO[t][0] && hora < TURNO[t][1]);
const hrefDe = (d: Date, id: string) => `/calendario?d=${todayStr(d)}&a=${id}`;

const item = (r: Linha, comDia = false): ItemAgenda => ({
  id: r.id,
  hora: comDia ? `${ddmm(todayStr(r.startsAt))} ${formatTime(r.startsAt)}` : formatTime(r.startsAt),
  cliente: r.clientName,
  servico: r.serviceName,
  href: hrefDe(r.startsAt, r.id),
  ...(r.status === "pending_confirmation" ? { aviso: "Sem resposta" } : r.status === "reschedule_requested" ? { aviso: "Quer remarcar" } : {}),
});
const agenda = (dia: string, rows: Linha[], comDia = false): Cartao | undefined =>
  rows.length ? { k: "agenda", dia, itens: rows.slice(0, ITENS).map((r) => item(r, comDia)), mais: Math.max(0, rows.length - ITENS) } : undefined;

const noDia = (x: Ctx, dia: string, ate = dia) =>
  listDay(x.tx, [dayRange(dia)[0], dayRange(ate)[1]], x.own).then((l) => l.filter((r) => r.status !== "no_show"));

/** Um comentário por conta própria, no máximo: confirmação, vão na agenda, aniversário. */
async function iniciativa(x: Ctx): Promise<Parcial> {
  const rows = (await noDia(x, x.hoje)).filter((r) => r.startsAt > x.now);
  const sem = rows.filter((r) => r.status === "pending_confirmation");
  if (sem.length) {
    const s = sem.length === 1 ? x.diz("nota_confirmar", { n: firstName(sem[0]!.clientName) }) : x.diz("nota_confirmar_varios", { n: sem.length });
    return { falas: [s], sugestoes: ["O que está pendente?"] };
  }
  if (canAs(x.me, "agenda.edit", x.own ?? x.scope.defaultId)) {
    const [hoje] = await loadFreeSlots(x.tx, { from: x.hoje, days: 1, durationMin: 60, now: x.now, professionalId: x.own ?? x.scope.defaultId });
    if (hoje && rows.length) return { falas: [x.diz("nota_vao", { hora: hoje.times[0]! })], sugestoes: [`Marcar hoje às ${hoje.times[0]}`] };
  }
  const niver = await aniversarios(x, 1);
  if (niver[0]) return { falas: [x.diz("nota_niver", { n: firstName(niver[0].name) })], sugestoes: ["Aniversariantes da semana"] };
  return { falas: [] };
}

async function agendaDia(x: Ctx): Promise<Parcial> {
  if (x.c.periodo && !x.c.dia) {
    const rows = (await noDia(x, x.hoje, addDays(x.hoje, x.c.periodo === "mes" ? 30 : 6))).filter((r) => r.endsAt > x.now);
    if (!rows.length) return { falas: [x.diz("semana_vazia")], cara: { mood: "relax" }, sugestoes: ["Horários livres"] };
    const s = x.c.periodo === "mes" ? `Os próximos 30 dias têm ${atendimentos(rows.length)}.` : x.diz("semana", { n: atendimentos(rows.length) });
    return { falas: [s], cartao: agenda(x.hoje, rows, true), cara: { mood: "focused", objeto: "caderno" }, sugestoes: ["E amanhã?", "Horários livres"] };
  }
  const dia = x.c.dia ?? x.hoje;
  const d = dizDia(dia, x.hoje);
  const rows = (await noDia(x, dia)).filter((r) => noTurno(formatTime(r.startsAt), x.c.turno));
  const outro = dia === x.hoje ? "E amanhã?" : "E hoje?";
  if (!rows.length) return { falas: [x.diz("dia_vazio", d)], cara: { mood: "relax" }, sugestoes: [dia < x.hoje ? outro : `Horários livres ${d.diaMin}`, outro] };
  if (dia < x.hoje) return { falas: [x.diz("dia_passado", { ...d, n: atendimentos(rows.length) })], cartao: agenda(dia, rows), cara: { mood: "focused", objeto: "caderno" }, sugestoes: [`Quanto entrou ${d.diaMin}?`, outro] };
  const falta = rows.filter((r) => r.startsAt > x.now);
  if (dia === x.hoje && !falta.length)
    return { falas: [x.diz("dia_acabou", { n: atendimentos(rows.length) })], cartao: agenda(dia, rows), cara: { mood: "orgulho" }, sugestoes: ["Quanto entrou hoje?", "E amanhã?"] };
  const q = falta[0]!;
  const v = { ...d, cliente: firstName(q.clientName), hora: formatTime(q.startsAt), n: atendimentos(rows.length) };
  const foi = rows.length - falta.length;
  const principal =
    dia === x.hoje && foi
      ? x.diz("dia_andando", { ...v, total: rows.length, feitos: foi === 1 ? "já foi 1" : `já foram ${foi}`, faltam: falta.length === 1 ? "falta 1" : `faltam ${falta.length}` })
      : x.diz("dia_cheio", v);
  const extra = dia === x.hoje ? await iniciativa(x) : { falas: [] as string[] };
  return {
    falas: [principal, ...extra.falas],
    cartao: agenda(dia, dia === x.hoje ? falta : rows),
    cara: { mood: "focused", objeto: "caderno" },
    sugestoes: [...("sugestoes" in extra ? (extra.sugestoes ?? []) : []), outro, `Horários livres ${d.diaMin}`],
  };
}

async function proximo(x: Ctx): Promise<Parcial> {
  const [r] = (await noDia(x, x.hoje, addDays(x.hoje, 7))).filter((a) => a.startsAt > x.now);
  if (!r) return { falas: [x.diz("sem_proximo")], cara: { mood: "relax" }, sugestoes: ["Horários livres"] };
  const quando = quandoE(r.startsAt, x.now, formatTime(r.startsAt));
  const extra = r.status === "pending_confirmation" ? { falas: [x.diz("nota_confirmar", { n: firstName(r.clientName) })] } : { falas: [] };
  return {
    falas: [x.diz("proximo", { cliente: firstName(r.clientName), quando, servico: r.serviceName }), ...extra.falas],
    cartao: agenda(todayStr(r.startsAt), [r], todayStr(r.startsAt) !== x.hoje),
    cara: { mood: "curioso" },
    sugestoes: ["Como está meu dia?", `Ficha de ${r.clientName}`],
  };
}

const proDe = (x: Ctx) => x.own ?? x.scope.defaultId;
/** Os serviços pedidos, no preço e no tempo de quem atende. */
async function servicosDe(x: Ctx) {
  const lista = await bookableFor(x.tx, proDe(x));
  const ditos = (x.c.servicos ?? []).map((id) => lista.find((s) => s.id === id)).filter((s) => s !== undefined);
  return { lista: lista.filter((s) => s.active), ditos, minutos: ditos.reduce((t, s) => t + s.durationMin, 0), folga: Math.max(0, ...ditos.map((s) => s.bufferMin)) };
}

/** Horários do dia; sem nenhum, o próximo dia que tem. Diz se o dia pedido é fechado ou só está cheio. */
async function procuraVaga(x: Ctx, dia: string, minutos: number): Promise<{ dia: string; times: string[]; motivo?: "fechado" | "cheio" } | null> {
  const args = { durationMin: minutos, now: x.now, professionalId: proDe(x) };
  const [d] = await loadFreeSlots(x.tx, { ...args, from: dia, days: 1 });
  const bons = d?.times.filter((t) => noTurno(t, x.c.turno)) ?? [];
  if (bons.length) return { dia, times: bons };
  const semana = await getHours(x.tx, proDe(x));
  const motivo = semana[weekdayOf(dia)] ? "cheio" : "fechado";
  const outros = await loadFreeSlots(x.tx, { ...args, from: addDays(dia, 1), days: 30 });
  for (const o of outros) {
    const t = o.times.filter((h) => noTurno(h, x.c.turno));
    if (t.length) return { dia: o.date, times: t, motivo };
  }
  return null;
}
const cartaoLivres = (dia: string, times: string[], manda: (h: string) => string): Cartao => ({
  k: "livres",
  dia,
  itens: times.slice(0, 12).map((hora) => ({ hora, manda: manda(hora) })),
});

async function horariosLivres(x: Ctx): Promise<Parcial> {
  const dia = x.c.dia ?? x.hoje;
  if (dia < x.hoje) return { falas: [x.diz("dia_ja_foi")], cara: { mood: "shy" }, sugestoes: ["Horários livres hoje", "Horários livres amanhã"] };
  const s = await servicosDe(x);
  const padrao = s.lista.find((v) => v.showInSlots);
  const minutos = s.ditos.length ? s.minutos + s.folga : (padrao?.durationMin ?? 30) + (padrao?.bufferMin ?? 0);
  const v = await procuraVaga(x, dia, minutos);
  if (!v) return { falas: [x.diz("sem_vaga")], cara: { mood: "worried" }, sugestoes: ["Como está meu dia?"] };
  const nomes = s.ditos.map((q) => q.name).join(" e ");
  const manda = (h: string) => `Marcar ${nomes ? `${nomes} ` : ""}dia ${ddmm(v.dia)} às ${h}`;
  const d = dizDia(dia, x.hoje);
  const texto = v.dia === dia ? x.diz("livres", d) : x.diz(v.motivo === "fechado" ? "livre_fechado" : "livre_proximo", { ...d, outro: nomeDia(v.dia, x.hoje) });
  return { falas: [texto], cartao: cartaoLivres(v.dia, v.times, manda), cara: { mood: "curioso", objeto: "lupa" }, sugestoes: ["E amanhã?", "E na sexta?"], campos: { ...x.c, dia } };
}

/** Quem é a pessoa do pedido. Devolve a pergunta pronta quando não dá para saber. */
async function quemE(x: Ctx, aoNaoAchar: "cadastrar" | "dizer"): Promise<{ quem: ClientListRow } | { pergunta: Parcial }> {
  if (!x.c.cliente && !x.memoria.clienteId) return { pergunta: { falas: [x.diz("pede_cliente")], falta: "cliente", cara: { mood: "curioso" } } };
  const lista = await searchClients(x.tx, "", await scopeFor(x.tx, x.me));
  // O id só vale com o nome a que ele pertence, e dentro do recorte de quem pergunta
  const porId = x.memoria.clienteId && (!x.c.cliente || x.c.cliente === x.memoria.campos.cliente) ? lista.find((c) => c.id === x.memoria.clienteId) : undefined;
  if (porId) return { quem: porId };
  const nome = x.c.cliente;
  if (!nome) return { pergunta: { falas: [x.diz("pede_cliente")], falta: "cliente", cara: { mood: "curioso" } } };
  const a = acharPessoa(nome, lista);
  if (a.tipo === "um") return { quem: a.quem };
  if (a.tipo === "nenhum") {
    const podeGravar = aoNaoAchar === "cadastrar" && !x.soConsulta && canAs(x.me, "clients.manage");
    return {
      pergunta: {
        falas: [podeGravar ? x.diz("nao_achei", { nome }) : `Não achei ${nome} nos seus clientes.`],
        cartao: podeGravar ? { k: "novo_cliente", nome, telefone: x.c.telefone ?? "" } : undefined,
        falta: "cliente",
        cara: { mood: "curioso", objeto: "lupa" },
      },
    };
  }
  return {
    pergunta: {
      falas: [a.tipo === "varios" ? x.diz("varios", { n: n(a.quem.length, "pessoa", "pessoas") }) : x.diz("parecidos", { nome })],
      cartao: { k: "clientes", ao: "escolher", itens: a.quem.slice(0, 8).map((c) => ({ id: c.id, nome: c.name, detalhe: phoneLabel(c.phoneE164) || "Sem WhatsApp" })) },
      falta: "cliente",
      cara: { mood: "curioso" },
    },
  };
}

/** Até 4: os que o cliente mais fez e, para completar, os primeiros do catálogo. */
async function sugereServicos(x: Ctx, clienteId: string, lista: { id: string; name: string }[]): Promise<string[]> {
  const { history } = await clientSummary(x.tx, clienteId, x.now, x.own);
  const feitos = history.flatMap((h) => h.service.split(/ \+ | e /)).filter((s) => lista.some((l) => l.name === s));
  const conta = new Map<string, number>();
  for (const s of feitos) conta.set(s, (conta.get(s) ?? 0) + 1);
  return [...new Set([...[...conta].sort((a, b) => b[1] - a[1]).map(([s]) => s), ...lista.map((l) => l.name)])].slice(0, 4);
}

async function agendar(x: Ctx): Promise<Parcial> {
  if (x.soConsulta) return { falas: [x.diz("so_consulta")], cara: { mood: "shy" }, esquece: true };
  if (!canAs(x.me, "agenda.edit", proDe(x))) return { falas: [x.diz("sem_acesso")], cara: { mood: "shy" }, esquece: true };
  const q = await quemE(x, "cadastrar");
  if ("pergunta" in q) return q.pergunta;
  const { quem } = q;
  const base = { campos: { ...x.c, cliente: quem.name }, clienteId: quem.id };
  const cliente = firstName(quem.name);
  const s = await servicosDe(x);
  if (!s.ditos.length)
    return { ...base, falas: [x.diz("pede_servico", { cliente })], falta: "servico", sugestoes: await sugereServicos(x, quem.id, s.lista), cara: { mood: "curioso" } };
  const { dia, hora } = x.c;
  if (!dia) return { ...base, falas: [x.diz("pede_dia")], falta: "dia", sugestoes: ["Hoje", "Amanhã", ...[2, 3].map((i) => nomeDia(addDays(x.hoje, i), x.hoje))], cara: { mood: "curioso" } };
  if (dia < x.hoje) return { ...base, campos: { ...base.campos, dia: undefined }, falas: [x.diz("dia_ja_foi")], falta: "dia", sugestoes: ["Hoje", "Amanhã"], cara: { mood: "shy" } };

  const total = s.minutos + s.folga;
  const d = dizDia(dia, x.hoje);
  const soHora = (h: string) => `às ${h}`;
  const outroDia = async (chave?: ChaveFala): Promise<Parcial> => {
    const v = await procuraVaga(x, dia, total);
    if (!v) return { ...base, falas: [x.diz("sem_vaga")], cara: { mood: "worried" } };
    const texto = v.dia !== dia ? x.diz(v.motivo === "fechado" ? "livre_fechado" : "livre_proximo", { ...d, outro: nomeDia(v.dia, x.hoje) }) : x.diz(chave ?? "pede_hora", { ...d, hora: hora ?? "" });
    const perto = hora && chave && v.dia === dia ? [...v.times].sort((a, b) => longe(a, hora) - longe(b, hora)).slice(0, 3).sort() : v.times;
    return { ...base, campos: { ...base.campos, dia: v.dia, hora: undefined }, falas: [texto], cartao: cartaoLivres(v.dia, perto, soHora), falta: "hora", cara: { mood: chave ? "worried" : "curioso", objeto: "lupa" } };
  };
  if (!hora) return outroDia();
  if (toInstant(dia, hora) < x.now) return outroDia("ja_passou");
  const { week, busy } = await loadBusy(x.tx, { from: dia, days: 1, professionalId: proDe(x) });
  const day = week[weekdayOf(dia)] ?? null;
  if (!day) return outroDia();
  if (!fitsAt({ date: dia, day, time: hora, durationMin: total, busy })) {
    const ocupa = fitsAt({ date: dia, day: { opens: "00:00", closes: "24:00" }, time: hora, durationMin: total, busy });
    return outroDia(ocupa ? "nao_cabe" : "ocupado");
  }
  const pro = proDe(x);
  return {
    ...base,
    falas: [x.diz("confere")],
    cartao: {
      k: "agendar",
      clienteId: quem.id,
      cliente: quem.name,
      servicos: s.ditos.map((v) => ({ id: v.id, nome: v.name })),
      dia,
      hora,
      centavos: s.ditos.reduce((t, v) => t + v.priceCents, 0),
      minutos: s.minutos,
      avisa: !!quem.phoneE164 && !quem.optedOutAt,
      ...(pro ? { profissionalId: pro } : {}),
      ...(x.scope.choices.length ? { profissional: x.scope.choices.find((p) => p.id === pro)?.label } : {}),
    },
    cara: { mood: "happy", objeto: "caderno" },
  };
}
const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3));
const longe = (a: string, b: string) => Math.abs(min(a) - min(b));

async function mexer(x: Ctx, acao: "remarcar" | "cancelar"): Promise<Parcial> {
  if (x.soConsulta) return { falas: [x.diz("so_consulta")], cara: { mood: "shy" }, esquece: true };
  const q = await quemE(x, "dizer");
  if ("pergunta" in q) return q.pergunta;
  const { quem } = q;
  const cliente = firstName(quem.name);
  const base = { campos: { cliente: quem.name }, clienteId: quem.id };
  const rows = (await noDia(x, x.hoje, addDays(x.hoje, 180))).filter((r) => r.clientId === quem.id && r.startsAt > x.now);
  const r = rows.find((a) => todayStr(a.startsAt) === x.c.dia) ?? rows[0];
  if (!r) return { ...base, falas: [x.diz("sem_horario", { cliente })], sugestoes: [`Marcar ${quem.name}`], cara: { mood: "curioso", objeto: "lupa" } };
  return {
    ...base,
    falas: [x.diz(acao, { cliente })],
    cartao: { k: "horario", id: r.id, cliente: r.clientName, servico: r.serviceName, quando: quandoE(r.startsAt, x.now, formatTime(r.startsAt)), href: hrefDe(r.startsAt, r.id), acao },
    cara: { mood: acao === "cancelar" ? "worried" : "focused", objeto: "caderno" },
  };
}

async function ganhos(x: Ctx): Promise<Parcial> {
  if (!canSeeDayMoney(x.me.role)) return { falas: [x.diz("dinheiro_fechado")], cara: { mood: "shy" }, sugestoes: ["Como está meu dia?"] };
  const dona = x.me.role === "owner";
  const p = x.c.dia ? undefined : x.c.periodo;
  const de = p === "semana" || p === "mes" ? inicioDe(p, x.hoje) : (x.c.dia ?? x.hoje);
  const ate = p === "semana" || p === "mes" ? x.hoje : de;
  const nome = p === "semana" ? { periodo: "Essa semana", periodoMin: "essa semana" } : p === "mes" ? { periodo: "Esse mês", periodoMin: "esse mês" } : { periodo: dizDia(de, x.hoje).dia, periodoMin: dizDia(de, x.hoje).diaMin };
  const rows = await noDia(x, de, ate);
  const s = summarize(dona ? ownerMoneyRows(rows) : rows);
  // Produtos são do estabelecimento: só entram na conta de quem responde por ele
  const produtos = dona ? (await salesTotals(x.tx, [dayRange(de)[0], dayRange(ate)[1]])).netCents : 0;
  const total = s.received + produtos;
  const linhas = [
    { rotulo: `${atendimentos(s.doneCount)} ${s.doneCount === 1 ? "concluído" : "concluídos"}`, centavos: s.received },
    ...(produtos ? [{ rotulo: "Produtos vendidos", centavos: produtos }] : []),
    ...(s.pending ? [{ rotulo: "Ainda para receber", centavos: s.pending }] : []),
  ];
  return {
    falas: [total ? x.diz("ganhos", { ...nome, valor: formatBRL(total) }) : x.diz("ganhos_zero", nome), ...(s.pending ? [x.diz("ganhos_falta", { valor: formatBRL(s.pending) })] : [])],
    cartao: { k: "valor", rotulo: `Recebido ${nome.periodoMin}`, centavos: total, linhas, ...(dona ? { href: "/financeiro" } : {}) },
    cara: total ? { mood: "orgulho", objeto: "moeda" } : { mood: "relax", objeto: "cafe" },
    sugestoes: p ? ["E hoje?", p === "mes" ? "E essa semana?" : "E esse mês?"] : ["E ontem?", "E esse mês?"],
  };
}

async function despesa(x: Ctx): Promise<Parcial> {
  if (!canAs(x.me, "finance.salon")) return { falas: [x.diz("dinheiro_fechado")], cara: { mood: "shy" }, esquece: true };
  if (x.soConsulta) return { falas: [x.diz("so_consulta")], cara: { mood: "shy" }, esquece: true };
  const { valor, descricao } = x.c;
  if (!valor) return { falas: [x.diz("pede_valor")], falta: "valor", cara: { mood: "curioso", objeto: "moeda" } };
  if (!descricao) return { falas: [x.diz("pede_descricao", { valor: formatBRL(valor) })], falta: "descricao", sugestoes: ["Produtos", "Conta de luz", "Aluguel"], cara: { mood: "curioso", objeto: "caderno" } };
  const id = categoriaDe(descricao);
  const nota = descricao.charAt(0).toUpperCase() + descricao.slice(1, 80);
  return {
    falas: [x.diz("despesa")],
    cartao: { k: "despesa", centavos: valor, descricao: nota, dia: x.c.dia ?? x.hoje, categoria: { id, nome: categoryLabel(id) } },
    cara: { mood: "focused", objeto: "caderno" },
  };
}

async function cliente(x: Ctx): Promise<Parcial> {
  const q = await quemE(x, "cadastrar");
  if ("pergunta" in q) return q.pergunta;
  const { quem } = q;
  const r = await clientSummary(x.tx, quem.id, x.now, x.own);
  const nome = firstName(quem.name);
  const falas = [r.last ? x.diz("ficha", { cliente: nome, n: n(r.visits, "vez", "vezes"), ultima: dizDia(todayStr(r.last.startsAt), x.hoje).diaMin }) : x.diz("ficha_nova", { cliente: nome })];
  if (r.next) falas.push(x.diz("ficha_volta", { quando: quandoE(r.next.startsAt, x.now, formatTime(r.next.startsAt)) }));
  return {
    campos: { cliente: quem.name },
    clienteId: quem.id,
    falas,
    cartao: { k: "clientes", ao: "abrir", itens: [{ id: quem.id, nome: quem.name, detalhe: phoneLabel(quem.phoneE164) || "Sem WhatsApp" }] },
    cara: { mood: "happy", objeto: "lupa" },
    sugestoes: r.next ? [`Remarcar ${quem.name}`] : [`Marcar ${quem.name}`],
  };
}

async function novoCliente(x: Ctx): Promise<Parcial> {
  if (x.soConsulta) return { falas: [x.diz("so_consulta")], cara: { mood: "shy" }, esquece: true };
  if (!canAs(x.me, "clients.manage")) return { falas: [x.diz("sem_acesso")], cara: { mood: "shy" }, esquece: true };
  const nome = x.c.cliente;
  if (!nome) return { falas: [x.diz("pede_cliente")], falta: "cliente", cara: { mood: "curioso", objeto: "caderno" } };
  const lista = await searchClients(x.tx, "", await scopeFor(x.tx, x.me));
  const fone = x.c.telefone ? toClientE164(x.c.telefone) : null;
  const ja = (fone ? lista.find((c) => c.phoneE164 === fone) : undefined) ?? lista.find((c) => acharPessoa(nome, [c]).tipo === "um" && c.name.trim().split(/\s+/).length === nome.split(" ").length);
  if (ja) return { falas: [x.diz("cliente_existe", { cliente: ja.name })], cartao: { k: "clientes", ao: "abrir", itens: [{ id: ja.id, nome: ja.name, detalhe: phoneLabel(ja.phoneE164) || "Sem WhatsApp" }] }, clienteId: ja.id, campos: { cliente: ja.name }, cara: { mood: "wink" }, sugestoes: [`Marcar ${ja.name}`] };
  const bonito = nome.split(" ").map((p) => (/^(da|de|do|das|dos|e)$/i.test(p) ? p.toLowerCase() : p.charAt(0).toUpperCase() + p.slice(1))).join(" ");
  return { falas: [x.diz("cadastrar")], cartao: { k: "novo_cliente", nome: bonito, telefone: fone ? phoneLabel(fone) : (x.c.telefone ?? "") }, cara: { mood: "happy", objeto: "caderno" } };
}

async function pendencias(x: Ctx): Promise<Parcial> {
  const p = await listPendencias(x.tx, x.now, await connectedProfessionalIds(x.me.tenantId), x.own);
  const total = countPendencias(p);
  if (!total) return { falas: [x.diz("sem_pendencia")], cara: { mood: "orgulho", objeto: "festa" }, sugestoes: ["Como está meu dia?", "Clientes sumidos"] };
  const itens = [
    { titulo: "Querem remarcar", n: p.toReschedule.length },
    { titulo: "Para concluir", n: p.toClose.length },
    { titulo: "Sem confirmar", n: p.toConfirm.length },
    { titulo: "Fora do Google Agenda", n: p.unsynced.length },
  ]
    .filter((i) => i.n)
    .map((i) => ({ ...i, href: "/pendencias" }));
  return { falas: [x.diz("pendencias", { n: n(total, "pendência", "pendências") })], cartao: { k: "pendencias", itens }, cara: { mood: "focused", objeto: "caderno" }, sugestoes: ["Como está meu dia?"] };
}

async function sumidos(x: Ctx): Promise<Parcial> {
  const l = await listDueReturns(x.tx, addDays(x.hoje, -365), x.hoje, x.now, await scopeFor(x.tx, x.me), x.own);
  if (!l.length) return { falas: [x.diz("sem_sumido")], cara: { mood: "happy" }, sugestoes: ["Aniversariantes da semana"] };
  return {
    falas: [x.diz("sumidos")],
    cartao: { k: "clientes", ao: "abrir", itens: l.slice(0, 8).map((c) => ({ id: c.clientId, nome: c.name, detalhe: `${c.service}, volta era ${ddmm(c.due!)}` })) },
    cara: { mood: "curioso", objeto: "lupa" },
    sugestoes: [`Marcar ${l[0]!.name}`],
  };
}

async function aniversarios(x: Ctx, dias: number) {
  const scopeId = await scopeFor(x.tx, x.me);
  const lista = await listBirthdays(x.tx, x.hoje, dias);
  if (!scopeId || !lista.length) return lista;
  const meus = new Set((await searchClients(x.tx, "", scopeId)).map((c) => c.id));
  return lista.filter((b) => meus.has(b.id));
}
async function aniversariantes(x: Ctx): Promise<Parcial> {
  const mes = x.c.periodo === "mes";
  const so = x.c.dia === x.hoje;
  const l = await aniversarios(x, so ? 1 : mes ? 31 : 7);
  const periodoMin = so ? "hoje" : mes ? "nos próximos 30 dias" : "nos próximos 7 dias";
  if (!l.length) return { falas: [x.diz("sem_aniversario", { periodoMin })], cara: { mood: "relax" }, sugestoes: mes ? [] : ["Aniversariantes do mês"] };
  return {
    falas: [x.diz("aniversarios", { periodoMin })],
    cartao: { k: "clientes", ao: "abrir", itens: l.slice(0, 8).map((b) => ({ id: b.id, nome: b.name, detalhe: dizDia(b.date, x.hoje).dia })) },
    cara: { mood: "happy", objeto: "festa" },
  };
}

const tituloDe = (href: string) => CATALOG.find((i) => "href" in i.target && i.target.href === href)?.title ?? { "/gestao": "Gestão", "/equipe": "Equipe" }[href] ?? "Abrir";

function abrirTela(x: Ctx): Parcial {
  const tela = x.c.tela;
  if (!tela) return naoSei(x);
  if (!canOpenPath(x.me.role, tela)) return { falas: [x.diz("sem_acesso")], cara: { mood: "shy" } };
  return { falas: [x.diz("abrir")], cartao: { k: "abrir", titulo: tituloDe(tela), href: tela }, cara: { mood: "wink" } };
}

function naoSei(x: Ctx): Parcial {
  const hit = searchCatalog(x.texto, { isOwner: x.me.role === "owner", typos: 0 }).find((h) => "href" in h.item.target && canOpenPath(x.me.role, h.item.target.href));
  const t = hit?.item.target;
  if (hit && t && "href" in t) return { falas: [x.diz("fora_tela")], cartao: { k: "abrir", titulo: hit.item.title, href: t.href }, cara: { mood: "curioso", objeto: "lupa" }, sugestoes: BASICAS.slice(0, 3), esquece: true };
  return { falas: [x.diz("fora")], cara: { mood: "shy" }, sugestoes: BASICAS.slice(0, 3), esquece: true };
}

async function desfazer(x: Ctx): Promise<Parcial> {
  const [a] = await loadRecentActions(x.tx, { userId: x.me.userId, role: x.me.role, professionalId: x.me.professionalId }, x.now);
  if (!a) return { falas: [x.diz("sem_desfazer")], cara: { mood: "relax" } };
  return { falas: [x.diz("desfazer")], cartao: { k: "desfazer", titulo: a.title, quando: a.slot || a.detail }, cara: { mood: "focused" } };
}

async function oi(x: Ctx): Promise<Parcial> {
  const d = await agendaDia({ ...x, c: {} });
  return { ...d, falas: [x.diz("oi", { oi: greeting(x.now, x.me.userName) }), d.falas[0]!], cara: { mood: "happy" }, sugestoes: BASICAS, esquece: true };
}

function responde(x: Ctx): Promise<Parcial> | Parcial {
  switch (x.leitura.intencao) {
    case "agenda_dia": return agendaDia(x);
    case "proximo": return proximo(x);
    case "horarios_livres": return horariosLivres(x);
    case "agendar": return agendar(x);
    case "remarcar": return mexer(x, "remarcar");
    case "cancelar": return mexer(x, "cancelar");
    case "ganhos": return ganhos(x);
    case "despesa": return despesa(x);
    case "cliente": return cliente(x);
    case "novo_cliente": return novoCliente(x);
    case "pendencias": return pendencias(x);
    case "sumidos": return sumidos(x);
    case "aniversariantes": return aniversariantes(x);
    case "abrir_tela": return abrirTela(x);
    case "desfazer": return desfazer(x);
    case "ajuda": return { falas: [x.diz("ajuda")], cara: { mood: "wink" }, sugestoes: BASICAS, esquece: true };
    case "saudacao": return oi(x);
    case "agradecimento": return { falas: [x.diz("agradecimento")], cara: { mood: "amor" }, sugestoes: BASICAS.slice(0, 3) };
    case "nao": return { falas: [x.diz("nao")], cara: { mood: "relax" }, sugestoes: BASICAS.slice(0, 3), esquece: true };
    case "papo": return { falas: [x.leitura.reacao ?? x.diz("papo")], cara: { mood: "happy", objeto: "cafe" }, sugestoes: BASICAS.slice(0, 3) };
    case "fora": return naoSei(x);
  }
}

/** Ações que a conta só para consulta não vê nos botões. */
const grava = (k: Cartao["k"]) => k === "agendar" || k === "despesa" || k === "novo_cliente" || k === "desfazer";

export async function resolver(p: Pedido): Promise<Resposta> {
  const ultima = p.memoria.ultimaFala;
  return withTenant(p.me.tenantId, async (tx) => {
    const x: Ctx = {
      ...p,
      tx,
      hoje: todayStr(p.now),
      own: ownAgendaId(p.me),
      c: p.leitura.campos,
      diz: (k, v = {}) => fala(k, v, p.vez, ultima, p.formal),
    };
    const r = await responde(x);
    const comenta = p.leitura.reacao && p.leitura.intencao !== "papo" ? [p.leitura.reacao] : [];
    const falas = [...comenta, ...r.falas].slice(0, 3);
    const mantem = r.esquece ? { campos: {} } : { intencao: p.leitura.intencao, campos: r.campos ?? p.leitura.campos, clienteId: r.clienteId, falta: r.falta };
    const passa = p.leitura.intencao === "agradecimento" || p.leitura.intencao === "papo";
    return {
      falas,
      ...(r.cartao && !(p.soConsulta && grava(r.cartao.k)) ? { cartao: r.cartao } : {}),
      cara: r.cara ?? { mood: "happy" },
      sugestoes: [...new Set(r.sugestoes ?? [])].slice(0, 4),
      // Agradecer ou puxar papo no meio não apaga o assunto
      memoria: { ...(passa ? { ...p.memoria } : mantem), ultimaFala: falas.at(-1) },
    };
  });
}

/** Ao abrir a conversa: bom dia e o dia em uma frase. */
export const abrir = (p: Omit<Pedido, "leitura" | "memoria" | "texto">) =>
  resolver({ ...p, texto: "", memoria: { campos: {} }, leitura: { intencao: "saudacao", campos: {}, certeza: "alta", fonte: "codigo" } });
