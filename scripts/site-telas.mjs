// Capturas reais do app para o site de apresentação: popula o banco local site_demo com salões inventados,
// sobe um `next dev` na porta 3210 com o relógio em 14/01/2027 e fotografa as telas em site/public/img/app.
//
//   DATABASE_URL=postgres://bubbly:bubbly@127.0.0.1:5451/site_demo node scripts/site-telas.mjs
//   opções: --temas=cachos,bolha  --telas=agenda,link   (sem opção: tudo)
//
// Cada rodada APAGA e recria o schema do site_demo. O endereço do banco é conferido antes de qualquer coisa.
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { mkdirSync, openSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import postgres from "postgres";

const require = createRequire(import.meta.url);
const sharp = createRequire(require.resolve("next/package.json"))("sharp");

const DB = process.env.DATABASE_URL ?? "";
if (!/^postgres(ql)?:\/\/[^/?]*@127\.0\.0\.1:5451\/site_demo$/.test(DB))
  throw new Error("Só roda no banco local de demonstração: 127.0.0.1:5451/site_demo");

const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split("=")[1]?.split(",");
const SO_TEMAS = arg("temas");
const SO_TELAS = arg("telas");

const PORTA = 3210;
const BASE = `http://localhost:${PORTA}`;
const SEGREDO = "segredo-de-demonstracao-do-site-bubbly-0000000000";
const AGORA = new Date("2027-01-14T10:20:00-03:00");
const HOJE = "2027-01-14";
const SAIDA = resolve("site/public/img/app");
const TMP = resolve(process.env.TELAS_TMP || join(tmpdir(), "bubbly-site-telas"));
const ZAP = join(TMP, "whatsapp.jsonl");

/* ───────────────────────── Salões de exemplo ───────────────────────── */

// serviço: [nome, minutos, reais, dias de retorno, cor]
// produto: [nome, estoque, mínimo, custo, preço]
// hoje: [hora, serviço]; os estados seguem a ordem de ESTADOS_HOJE
const SALOES = [
  {
    tema: "cachos", nome: "Espaço da Rê", dona: "Rê", slug: "espaco-da-re", segmentos: ["cabeleireiro", "colorista"],
    servicos: [["Corte", 45, 90, 45, "rosa"], ["Escova", 60, 70, 15, "lav"], ["Mechas", 180, 380, 90, "mel"], ["Coloração", 120, 190, 40, "lilas"]],
    hoje: [["08:00", 0], ["09:00", 1], ["10:30", 2], ["13:30", 0], ["14:30", 3], ["16:30", 1], ["17:45", 0]],
    clientes: ["Ana Paula Lima", "Bruna Castro", "Carla Menezes", "Débora Sales", "Elisa Prado", "Fernanda Rocha", "Gabriela Nunes", "Helena Duarte", "Isabela Moura", "Juliana Freitas", "Larissa Campos", "Mariana Torres", "Natália Reis", "Patrícia Gomes", "Renata Alves", "Sabrina Melo"],
    produtos: [["Tonalizante", 2, 4, 28, 0], ["Pó Blond", 5, 3, 45, 0], ["Máscara", 8, 3, 32, 69], ["Óleo", 6, 2, 22, 55], ["Ox 20 vol", 4, 2, 18, 0], ["Shampoo", 1, 3, 30, 64]],
    pacote: ["Escova, 4 sessões", 1, 240],
  },
  {
    tema: "bolha", nome: "Studio da Lia", dona: "Lia", slug: "studio-da-lia", segmentos: ["nail_designer"], mp: true,
    servicos: [["Esmaltação em gel", 90, 120, 21, "rosa"], ["Pé e mão", 75, 70, 15, "lav"], ["Fibra de vidro", 150, 180, 21, "lilas"], ["Manutenção", 90, 110, 20, "mel"]],
    hoje: [["08:00", 1], ["09:15", 0], ["11:00", 2], ["14:00", 1], ["15:30", 0], ["17:00", 3], ["18:45", 1]],
    clientes: ["Carla Menezes", "Júlia Andrade", "Renata Alves", "Beatriz Couto", "Camila Peixoto", "Daniela Freire", "Eduarda Pinto", "Flávia Ramos", "Giovana Leal", "Heloísa Dias", "Ingrid Barros", "Joana Vidal", "Lorena Matos", "Melissa Cunha", "Nicole Farias", "Priscila Teles"],
    produtos: [["Top coat", 2, 3, 24, 0], ["Gel base", 8, 3, 36, 0], ["Lixas", 25, 10, 2, 0], ["Óleo", 9, 4, 8, 25], ["Fibra", 1, 2, 30, 0], ["Creme", 7, 3, 14, 35]],
    pacote: ["Pé e mão, 4 sessões", 1, 240],
  },
  {
    tema: "franja", nome: "Ateliê da Bia", dona: "Bia", slug: "atelie-da-bia", segmentos: ["nail_designer"],
    servicos: [["Esmaltação em gel", 90, 115, 21, "rosa"], ["Pé e mão", 75, 75, 15, "lav"], ["Fibra de vidro", 150, 190, 21, "lilas"], ["Manutenção", 90, 110, 20, "mel"]],
    hoje: [["08:00", 1], ["09:15", 0], ["11:00", 2], ["14:00", 1], ["15:30", 0], ["17:00", 3], ["18:45", 1]],
    clientes: ["Amanda Reis", "Bianca Lopes", "Cecília Porto", "Dandara Silva", "Estela Vieira", "Fabiana Luz", "Graziela Mota", "Iara Sampaio", "Jéssica Brito", "Karina Paiva", "Luana Serra", "Marcela Pires", "Nayara Cruz", "Olívia Franco", "Paloma Rios", "Raquel Assis"],
    produtos: [["Top coat", 2, 3, 24, 0], ["Gel base", 8, 3, 36, 0], ["Lixas", 25, 10, 2, 0], ["Óleo", 9, 4, 8, 25], ["Fibra", 1, 2, 30, 0], ["Creme", 7, 3, 14, 35]],
    pacote: ["Pé e mão, 4 sessões", 1, 260],
  },
  {
    tema: "gatinho", nome: "Olhar da Nina", dona: "Nina", slug: "olhar-da-nina", segmentos: ["lash_designer", "designer_sobrancelhas", "micropigmentador"],
    servicos: [["Volume russo", 150, 180, 15, "lilas"], ["Fio a fio", 120, 140, 15, "lav"], ["Design de sobrancelha", 45, 55, 20, "rosa"], ["Micropigmentação", 150, 450, 40, "mel"]],
    hoje: [["08:00", 2], ["09:00", 2], ["10:30", 3], ["13:30", 1], ["15:45", 2], ["16:45", 2], ["17:45", 1]],
    clientes: ["Aline Barreto", "Brenda Lacerda", "Clara Monteiro", "Diana Queiroz", "Emily Souza", "Fernanda Guedes", "Gisele Amorim", "Hanna Coelho", "Isadora Neves", "Jordana Maia", "Kelly Fontes", "Letícia Braga", "Marina Sena", "Paula Viana", "Sofia Rangel", "Tainá Borges"],
    produtos: [["Cola", 1, 2, 85, 0], ["Fios 0.07", 6, 3, 38, 0], ["Removedor", 4, 2, 30, 0], ["Shampoo", 9, 4, 12, 35], ["Henna", 1, 2, 26, 0], ["Sérum", 6, 2, 34, 79]],
    pacote: ["Design, 4 sessões", 2, 190],
  },
  {
    tema: "rabo", nome: "Sala da Teca", dona: "Teca", slug: "sala-da-teca", segmentos: ["esteticista", "massoterapeuta", "depilacao"],
    servicos: [["Drenagem", 60, 120, 7, "verde"], ["Limpeza de pele", 90, 150, 30, "rosa"], ["Massagem relaxante", 60, 110, 20, "azul"], ["Depilação", 45, 80, 25, "mel"]],
    hoje: [["08:00", 0], ["09:15", 3], ["10:30", 1], ["13:30", 2], ["15:00", 0], ["16:15", 2], ["17:30", 3]],
    clientes: ["Adriana Leite", "Bárbara Nogueira", "Cíntia Arruda", "Denise Falcão", "Érica Bastos", "Fátima Medeiros", "Glória Pacheco", "Hilda Sarmento", "Ivone Carvalho", "Janaína Lobo", "Luciana Telles", "Mônica Seabra", "Rosa Figueiredo", "Simone Tavares", "Vanessa Godoy", "Yasmin Correia"],
    produtos: [["Óleo", 2, 3, 28, 0], ["Cera", 5, 2, 42, 0], ["Argila", 7, 3, 16, 0], ["Protetor", 6, 3, 38, 79], ["Máscara", 1, 2, 35, 0], ["Creme", 9, 3, 19, 45]],
    pacote: ["Drenagem, 4 sessões", 0, 420],
  },
  {
    tema: "topete", nome: "Barbearia do Téo", dona: "Téo", slug: "barbearia-do-teo", segmentos: ["barbeiro"],
    servicos: [["Corte", 40, 45, 25, "azul"], ["Barba", 30, 35, 12, "mel"], ["Degradê", 45, 55, 15, "lav"], ["Corte e barba", 60, 70, 20, "verde"]],
    hoje: [["08:30", 0], ["09:30", 2], ["10:30", 3], ["14:00", 1], ["15:00", 0], ["16:30", 2], ["18:00", 3]],
    clientes: ["André Barros", "Bruno Siqueira", "Caio Ferraz", "Diego Moraes", "Eduardo Lins", "Felipe Aragão", "Gustavo Rezende", "Henrique Paz", "Igor Valente", "João Pedro Cruz", "Leonardo Dantas", "Matheus Rocha", "Nicolas Prado", "Otávio Salles", "Rafael Bento", "Thiago Macedo"],
    produtos: [["Pomada", 2, 4, 18, 45], ["Óleo", 8, 3, 15, 40], ["Lâminas", 1, 3, 22, 0], ["Shampoo", 6, 3, 14, 35], ["Loção", 7, 3, 16, 38], ["Gel", 5, 2, 12, 0]],
    pacote: ["4 cortes", 0, 150],
  },
];

const ESTADOS_HOJE = ["done", "done", "confirmed", "confirmed", "pending_confirmation", "reschedule_requested", "confirmed"];

/* ───────────────────────── Banco ───────────────────────── */

const dia = (n) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const instante = (data, hora) => new Date(`${data}T${hora}:00-03:00`);
const mais = (d, min) => new Date(d.getTime() + min * 60_000);
const fone = (i) => `+551190000${String(i + 11).padStart(4, "0")}`;

async function recriarBanco() {
  const sql = postgres(DB, { max: 1, onnotice: () => {} });
  await sql.unsafe("drop schema public cascade; create schema public; grant usage on schema public to public");
  await sql.end();
  execFileSync(process.execPath, ["scripts/migrate.mjs"], { env: { ...process.env, DATABASE_URL: DB }, stdio: "pipe" });
}

async function semear(sql, s) {
  const [{ id: tid }] = await sql`
    insert into tenants (name, owner_name, business_phone, segments, whatsapp_instance, public_slug, public_booking_on,
      pix_key, deposit_mode, monthly_goal_cents, city, state, created_at, ai_enabled)
    values (${s.nome}, ${s.dona}, ${"+5511900000001"}, ${s.segmentos}, ${"demo-" + s.tema}, ${s.slug}, true,
      ${"contato@exemplo.com.br"}, ${s.mp ? "mercadopago" : "pix_key"}, ${s.tema === "topete" ? 450000 : 800000}, 'São Paulo', 'SP',
      ${instante(dia(-200), "09:00")}, true)
    returning id`;
  const uid = randomUUID();
  const token = randomUUID().replace(/-/g, "");
  await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, ${s.dona}, ${s.tema + "@exemplo.test"}, true)`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, ${new Date("2028-06-01T12:00:00Z")}, ${token}, ${uid})`;
  const [{ id: pro }] = await sql`select default_professional_id(${tid}) as id`;
  await sql`update professionals set display_name = ${s.dona}, setup_done_at = now() where id = ${pro}`;
  const feito = instante(dia(-100), "09:00");
  await sql`insert into memberships (user_id, tenant_id, professional_id, mascot, tour_done_at, onboarding_done_at, page_tours_seen)
    values (${uid}, ${tid}, ${pro}, ${s.tema}, ${feito}, ${feito}, ${["financeiro", "clientes", "pagamentos-equipe", "recursos"]})`;
  await sql`insert into launch_feedback (tenant_id, user_id, skipped) values (${tid}, ${uid}, true)`;
  for (let wd = 1; wd <= 6; wd++)
    await sql`insert into working_hours (tenant_id, professional_id, weekday, opens, closes) values (${tid}, ${pro}, ${wd}, '08:00', '20:00')`;
  if (s.mp)
    await sql`insert into payment_accounts (tenant_id, mp_user_id, access_token, live_mode, expires_at)
      values (${tid}, ${"demo-" + s.tema}, 'falso', false, ${new Date("2028-06-01T12:00:00Z")})`;

  const servicos = [];
  for (const [i, [nome, min, reais, retorno, cor]] of s.servicos.entries()) {
    const [{ id }] = await sql`insert into services (tenant_id, name, duration_min, price_cents, return_days, color, position)
      values (${tid}, ${nome}, ${min}, ${reais * 100}, ${retorno}, ${cor}, ${i}) returning id`;
    servicos.push({ id, nome, min, centavos: reais * 100, retorno });
  }

  const clientes = [];
  for (const [i, nome] of s.clientes.entries()) {
    const [{ id }] = await sql`insert into clients (tenant_id, name, phone_e164, created_at)
      values (${tid}, ${nome}, ${fone(i)}, ${instante(dia(-120 + i), "10:00")}) returning id`;
    clientes.push({ id, nome });
  }

  async function marcar(data, hora, si, ci, status, extra = {}) {
    const sv = servicos[si];
    const ini = instante(data, hora);
    const [{ id }] = await sql`insert into appointments (tenant_id, professional_id, client_id, service_id, starts_at, ends_at, price_cents, status, reply_at, created_at)
      values (${tid}, ${pro}, ${clientes[ci].id}, ${sv.id}, ${ini}, ${mais(ini, sv.min)}, ${sv.centavos}, ${status},
        ${status === "confirmed" ? mais(ini, -1440) : null}, ${mais(ini, -4320)})
      returning id`;
    await sql`insert into appointment_services (appointment_id, tenant_id, service_id, position, price_cents, duration_min)
      values (${id}, ${tid}, ${sv.id}, 0, ${sv.centavos}, ${sv.min})`;
    // O app grava estes campos ao concluir e ao enviar as mensagens
    if (status === "done") await sql`update appointments set return_due_on = ${dia(Math.round((Date.parse(data) - Date.parse(HOJE)) / 86_400_000) + sv.retorno)} where id = ${id}`;
    else await sql`update appointments set booking_sent_at = ${mais(ini, -4300)}, reminder_sent_at = ${ini < mais(AGORA, 1440) ? mais(ini, -1440) : null} where id = ${id}`;
    if (extra.pacote) await sql`update appointments set client_package_id = ${extra.pacote} where id = ${id}`;
    return { ...sv, id, ini, cliente: clientes[ci] };
  }
  const lancar = (l) =>
    sql`insert into client_ledger ${sql({ tenant_id: tid, occurred_at: AGORA, created_at: AGORA, ...l })}`;

  // Hoje: clientes 3..9
  const hoje = [];
  for (const [i, [hora, si]] of s.hoje.entries()) hoje.push(await marcar(HOJE, hora, si, 3 + i, ESTADOS_HOJE[i]));
  // Sinal pago (30%) em dois atendimentos de hoje
  for (const a of [hoje[2], hoje[6]])
    await lancar({ client_id: a.cliente.id, appointment_id: a.id, kind: "payment", amount_cents: Math.round(a.centavos * 0.3 / 100) * 100, method: "pix", occurred_at: mais(a.ini, -2880) });

  // Pacote em uso (cliente 2): 4 sessões, 2 usadas
  const [nomePacote, si, reais] = s.pacote;
  const sv = servicos[si];
  const [{ id: modelo }] = await sql`insert into package_templates (tenant_id, kind, name, service_id, service_ids, sessions_total, price_cents, valid_days)
    values (${tid}, 'sessions', ${nomePacote}, ${sv.id}, ${[sv.id]}, 4, ${reais * 100}, 90) returning id`;
  const [{ id: pacote }] = await sql`insert into client_packages (tenant_id, client_id, template_id, name, service_id, service_ids, sessions_total, price_cents, sold_on, expires_on, created_at)
    values (${tid}, ${clientes[2].id}, ${modelo}, ${nomePacote}, ${sv.id}, ${[sv.id]}, 4, ${reais * 100}, ${dia(-17)}, ${dia(73)}, ${instante(dia(-17), "15:00")}) returning id`;
  const base = { client_id: clientes[2].id, client_package_id: pacote };
  await lancar({ ...base, kind: "session_grant", sessions: 4, reason: `Pacote ${nomePacote}`, occurred_at: instante(dia(-17), "15:00") });
  await lancar({ ...base, kind: "payment", amount_cents: reais * 100, method: "pix", occurred_at: instante(dia(-17), "15:00") });
  for (const [data, hora] of [[dia(-10), "18:30"], [dia(-3), "18:30"]]) {
    const a = await marcar(data, hora, si, 2, "done", { pacote });
    await lancar({ ...base, appointment_id: a.id, kind: "session_reserve", sessions: 1, amount_cents: (reais * 100) / 4, reason: `Sessão do pacote ${nomePacote}`, occurred_at: a.ini });
  }
  // Crédito guardado da mesma cliente (extrato)
  await lancar({ client_id: clientes[2].id, kind: "credit_in", amount_cents: 4000, reason: "Cancelamento de 07/01", occurred_at: instante(dia(-7), "09:00") });

  // Restante da semana e do mês (clientes 0, 1 e 3..11). Grade fixa, sem sobreposição.
  const grade = ["08:00", "11:15", "14:30", "17:45"];
  const rodizio = [0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  let n = 0;
  for (const d of [-10, -9, -8, -7, -6, -5, -3, -2, -1]) {
    // Nos dias da sessão do pacote (18:30) o último horário fica livre
    for (const hora of d === -10 || d === -3 ? grade.slice(0, 3) : grade) {
      await marcar(dia(d), hora, (n * 3 + 1) % servicos.length, rodizio[n % rodizio.length], "done");
      n++;
    }
  }
  // Amanhã (confirmações) e os próximos dias
  const amanha = ["confirmed", "reschedule_requested", "confirmed", "confirmed"];
  for (const [i, hora] of grade.entries()) await marcar(dia(1), hora, i % servicos.length, [0, 1, 10, 11][i], amanha[i]);
  for (const [j, d] of [2, 4, 5, 6, 7, 11, 13, 14].entries())
    for (const [i, hora] of grade.slice(0, 2 + (j % 2)).entries())
      await marcar(dia(d), hora, (i + j) % servicos.length, [0, 1, 10, 11, 4][(i + j) % 5], i === 1 ? "pending_confirmation" : "confirmed");

  // Na hora de voltar (clientes 12..15): uma visita concluída e nada marcado
  for (const [i, atraso] of [6, 4, 2, 0].entries()) {
    const si2 = i % servicos.length;
    await marcar(dia(-servicos[si2].retorno - atraso), ["00:00", "03:30", "20:50", "23:00"][i], si2, 12 + i, "done");
  }

  for (const [i, [nome, estoque, minimo, custo, preco]] of s.produtos.entries()) {
    const [{ id }] = await sql`insert into products (tenant_id, name, use_kind, price_cents, cost_cents, min_stock, position)
      values (${tid}, ${nome}, ${preco ? "both" : "internal"}, ${preco ? preco * 100 : null}, ${custo * 100}, ${minimo}, ${i}) returning id`;
    await sql`insert into stock_moves (tenant_id, product_id, kind, qty, unit_cost_cents, occurred_at)
      values (${tid}, ${id}, 'purchase', ${estoque + 2}, ${custo * 100}, ${instante(dia(-9), "12:00")})`;
    await sql`insert into stock_moves (tenant_id, product_id, kind, qty, occurred_at)
      values (${tid}, ${id}, 'internal_use', -2, ${instante(dia(-2), "12:00")})`;
  }

  for (const [nome, reais, categoria, vence] of [["Aluguel da sala", 900, "aluguel", 5], ["Internet", 99, "contas", 10]]) {
    const [{ id }] = await sql`insert into recurring_expenses (tenant_id, name, amount_cents, category, due_day, last_month)
      values (${tid}, ${nome}, ${reais * 100}, ${categoria}, ${vence}, '2027-01-01') returning id`;
    await sql`insert into expenses (tenant_id, spent_on, amount_cents, category, note, recurring_id)
      values (${tid}, ${`2027-01-${String(vence).padStart(2, "0")}`}, ${reais * 100}, ${categoria}, ${nome}, ${id})`;
  }
  for (const [nome, reais, categoria, d] of [["Reposição de material", 312, "produtos", -9], ["Energia", 168, "contas", -6], ["Anúncio no Instagram", 80, "marketing", -3]])
    await sql`insert into expenses (tenant_id, spent_on, amount_cents, category, note) values (${tid}, ${dia(d)}, ${reais * 100}, ${categoria}, ${nome})`;

  return { ...s, tid, token, servicos, clientes, sinal: hoje[2], pendente: hoje[4] };
}

/* ───────────────────────── Servidor ───────────────────────── */

// Vai para o NODE_OPTIONS do servidor: desloca o relógio e responde pelo WhatsApp de mentira.
// Nenhum pedido sai da máquina.
const PRELOAD = `
const fs = require("node:fs");
const Real = Date;
const desloca = Number(process.env.TELAS_DESLOCAMENTO);
globalThis.Date = new Proxy(Real, {
  construct: (t, a, nt) => Reflect.construct(t, a.length ? a : [t.now() + desloca], nt),
  apply: () => new Real(Real.now() + desloca).toString(),
  get: (t, p, r) => (p === "now" ? () => t.now() + desloca : Reflect.get(t, p, r)),
});
const real = globalThis.fetch;
const json = (b) => new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json" } });
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return real(input, init);
  if (url.hostname !== "evolution.invalid") throw new Error("demonstração sem rede: " + url.hostname);
  if (url.pathname.includes("/message/")) {
    fs.appendFileSync(process.env.TELAS_ZAP, String(init && init.body) + "\\n");
    return json({ key: { id: "demo-" + Real.now() } });
  }
  if (url.pathname.includes("fetchInstances")) return json([{ ownerJid: "5511900000001@s.whatsapp.net" }]);
  return json({ instance: { state: "open" } });
};
`;

async function subirServidor() {
  if (await fetch(`${BASE}/login`).then(() => true, () => false))
    throw new Error(`Já existe algo na porta ${PORTA}; não vou usar nem encerrar.`);
  const preload = join(TMP, "preload.cjs").replaceAll("\\", "/");
  writeFileSync(preload, PRELOAD);
  writeFileSync(ZAP, "");
  const log = openSync(join(TMP, "next.log"), "w");
  const env = {
    ...process.env,
    DATABASE_URL: DB,
    BETTER_AUTH_URL: BASE,
    BETTER_AUTH_SECRET: SEGREDO,
    EVOLUTION_URL: "http://evolution.invalid",
    EVOLUTION_API_KEY: "falsa",
    MP_ENABLED: "true",
    MP_CLIENT_ID: "falso",
    MP_CLIENT_SECRET: "falso",
    MP_WEBHOOK_SECRET: "falso",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    RESEND_API_KEY: "",
    ANTHROPIC_API_KEY: "",
    NEXT_TELEMETRY_DISABLED: "1",
    TELAS_DESLOCAMENTO: String(AGORA.getTime() - Date.now()),
    TELAS_ZAP: ZAP,
    NODE_OPTIONS: `--require ${preload}`,
  };
  const p = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "-p", String(PORTA)], { env, stdio: ["ignore", log, log] });
  console.log("next dev, PID", p.pid);
  for (let i = 0; i < 180; i++) {
    if (await fetch(`${BASE}/login`).then((r) => r.ok, () => false)) return p;
    await new Promise((r) => setTimeout(r, 1000));
  }
  derrubar(p);
  throw new Error("o servidor não respondeu; veja " + join(TMP, "next.log"));
}

function derrubar(p) {
  if (process.platform === "win32") spawnSync("taskkill", ["/PID", String(p.pid), "/T", "/F"]);
  else p.kill();
}

/* ───────────────────────── Capturas ───────────────────────── */

const SEM_RUIDO = `
  nextjs-portal, [data-sonner-toaster], .status-fill { display: none !important; }
  * { scrollbar-width: none !important; caret-color: transparent !important; }
  *::-webkit-scrollbar { display: none !important; }
`;

async function assentar(page) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.addStyleTag({ content: SEM_RUIDO });
  await page.waitForFunction(() => !document.querySelector(".skeleton, .spin, [aria-busy='true']"), null, { timeout: 30_000 }).catch(() => console.log("  (ainda carregando)"));
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2500);
}

async function ir(page, caminho) {
  await page.goto(BASE + caminho, { waitUntil: "load", timeout: 120_000 });
  await assentar(page);
}

/** Põe o elemento perto do topo (folha ou página), com folga. */
async function mostrar(page, locator, folga = 16) {
  await locator.first().evaluate((el, f) => {
    el.style.scrollMarginTop = `${f}px`;
    el.scrollIntoView({ block: "start" });
  }, folga);
  await page.waitForTimeout(800);
}

// Folga no fim da folha para o trecho de baixo poder subir até a metade de cima
const folgaNoFim = (dentro) => dentro.first().evaluate((el) => {
  let caixa = el.parentElement;
  while (caixa && !/auto|scroll/.test(getComputedStyle(caixa).overflowY)) caixa = caixa.parentElement;
  if (caixa) caixa.style.paddingBottom = "320px";
});

async function foto(page, tema, tela) {
  await page.addStyleTag({ content: SEM_RUIDO });
  // O `next dev` roda os efeitos duas vezes e deixa um contorno de foco no título
  await page.evaluate(() => { if (document.activeElement?.matches("h1, h2")) document.activeElement.blur(); });
  const png = await page.screenshot();
  const pasta = join(SAIDA, tema);
  mkdirSync(pasta, { recursive: true });
  let info;
  for (const quality of [82, 74, 66]) {
    info = await sharp(png).webp({ quality, effort: 6 }).toFile(join(pasta, `${tela}.webp`));
    if (info.size <= 92_000) break;
  }
  console.log(`  ${tema}/${tela}.webp ${Math.round(info.size / 1024)} KB`);
}

async function novoContexto(browser, token) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    colorScheme: "light",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
    bypassCSP: true,
    serviceWorkers: "block",
  });
  await ctx.clock.setFixedTime(AGORA);
  await ctx.addInitScript(() => Object.defineProperty(navigator, "standalone", { get: () => true }));
  if (token) {
    const sig = createHmac("sha256", SEGREDO).update(token).digest("base64");
    await ctx.addCookies([{ name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" }]);
  }
  return ctx;
}

/** Folha curta nasce no rodapé; o site só mostra a metade de cima, então ela ganha altura (o conteúdo não muda). */
async function folhaAlta(page) {
  await page.addStyleTag({ content: "[role=dialog] { min-height: 90dvh !important; }" });
  await page.waitForTimeout(800);
}

const botao = (page, nome) => page.getByRole("button", { name: nome });

// Telas com login. Cada função deixa a página pronta para a foto.
const TELAS = {
  // O alto do Painel (a rota é /agenda): resumo do dia; `agenda` é a mesma página já rolada até os horários
  painel: async (page) => {
    await ir(page, "/agenda");
  },
  agenda: async (page, s) => {
    await ir(page, "/agenda");
    await mostrar(page, page.getByText(s.clientes[3].nome), 130);
  },
  retorno: async (page) => {
    await ir(page, "/clientes");
    await mostrar(page, page.locator("section[aria-labelledby='para-chamar']"), 135);
  },
  sinal: async (page, s) => {
    await ir(page, `/agenda?appt=${s.sinal.id}`);
    await page.getByRole("dialog").first().waitFor();
    await folhaAlta(page);
  },
  pacote: async (page, s) => {
    await ir(page, `/clientes?c=${s.clientes[2].id}`);
    await folgaNoFim(botao(page, "Agendar sessões do pacote"));
    // O botão encostado no alto da folha, para o cartão de cima não sair pela metade
    await mostrar(page, botao(page, "Agendar sessões do pacote"), 8);
  },
  estoque: async (page) => {
    await ir(page, "/produtos?aba=estoque");
    await mostrar(page, page.getByText("Produtos", { exact: true }).last(), 30);
  },
  financeiro: async (page) => {
    await ir(page, "/financeiro");
  },
};

const TELAS_EXTRAS = {
  cachos: ["novo"],
  rabo: ["mensagem", "extrato"],
};

const TELAS_BOLHA = {
  novo: async (page, s) => {
    await ir(page, "/agenda");
    // O mesmo pedido que Vagas e Clientes fazem à folha "Novo agendamento"
    await page.evaluate((detail) => window.dispatchEvent(new CustomEvent("ayumi:novo-agendamento", { detail })), {
      clientId: s.clientes[0].id, date: dia(12), time: "14:00", serviceIds: [s.servicos[2].id, s.servicos[0].id],
    });
    await page.getByRole("dialog").first().waitFor();
    await assentar(page);
    await mostrar(page, page.getByRole("dialog").getByText("Total", { exact: true }), 295);
  },
  mensagem: async (page) => {
    await ir(page, "/ajustes/mensagens");
    await page.getByRole("button", { name: /lembrete|1º aviso/i }).first().click();
    await assentar(page);
    await page.getByRole("dialog").getByText("Ver como chega").click();
    await assentar(page);
    await folgaNoFim(page.getByRole("dialog").locator("textarea"));
    // A caixa do texto tem alça para redimensionar; menor, a prévia cabe junto
    await page.getByRole("dialog").locator("textarea").evaluate((el) => { el.style.height = el.style.minHeight = "104px"; });
    await mostrar(page, page.getByRole("dialog").locator("textarea"), 120);
  },
  confirmacoes: async (page, s) => {
    await ir(page, `/agenda?d=${dia(1)}`);
    await mostrar(page, page.getByText(s.clientes[0].nome), 130);
  },
  "pedir-sinal": async (page, s) => {
    await ir(page, `/agenda?appt=${s.pendente.id}`);
    await page.getByRole("dialog").getByRole("button", { name: /Mensagens ao cliente/i }).click();
    await assentar(page);
    await folgaNoFim(page.getByRole("dialog").getByText("Pedir sinal", { exact: true }));
    await mostrar(page, page.getByRole("dialog").getByText("Pedir sinal", { exact: true }), 120);
  },
  "vender-pacote": async (page, s) => {
    await ir(page, `/clientes?c=${s.clientes[0].id}`);
    await botao(page, "Vender pacote").first().click();
    await assentar(page);
    await page.getByRole("dialog").last().getByRole("radio", { name: /Link/ }).or(botao(page, /^Link/)).first().click();
    await assentar(page);
    await folhaAlta(page);
  },
  extrato: async (page, s) => {
    await ir(page, `/clientes?c=${s.clientes[2].id}`);
    await mostrar(page, page.getByRole("dialog").getByText(/^Crédito/i), 20);
  },
  despesas: async (page) => {
    await ir(page, "/financeiro");
    await mostrar(page, page.locator("section[aria-labelledby='fixas']"), 12);
  },
  "servicos-mes": async (page) => {
    await ir(page, "/financeiro");
    await mostrar(page, page.locator("section[aria-labelledby='por-servico']"), 70);
  },
  calendario: async (page) => {
    await ir(page, "/calendario");
    // O título do mês seguinte fica cortado atrás da barra de navegação: some só o texto dele.
    // Rolar não serve: subindo, o cabeçalho passa a dizer 2026.
    await page.getByText("Fevereiro", { exact: true }).first().evaluate((el) => { el.style.visibility = "hidden"; });
  },
};

// Link público, sem login, como o cliente vê. A ordem importa: cada passo continua do anterior.
async function publico(browser, s, quer) {
  const ctx = await novoContexto(browser);
  const page = await ctx.newPage();
  try {
    await ir(page, `/s/${s.slug}`);
    if (quer("link-servicos")) await foto(page, s.tema, "link-servicos");
    await botao(page, new RegExp(`^${s.servicos[0].nome}\\s*\\d+ min`)).click();
    await assentar(page);
    await botao(page, /16\/01/).click();
    await page.getByRole("group", { name: "Horários livres" }).getByRole("button").nth(3).click();
    await assentar(page);
    if (quer("link")) await foto(page, s.tema, "link");
    if (!quer("link-codigo") && !quer("link-pronto")) return;
    await botao(page, /^Continuar/).click();
    await page.getByLabel("Seu WhatsApp").fill("(11) 90000-0090");
    await botao(page, "Enviar código").click();
    await page.getByLabel(/Código que chegou/).waitFor({ timeout: 60_000 });
    const codigo = /(?:: |\*)(\d{6})[.*]/.exec(JSON.parse(readFileSync(ZAP, "utf8").trim().split("\n").at(-1)).text)[1];
    await page.getByLabel(/Código que chegou/).fill(codigo);
    await assentar(page);
    if (quer("link-codigo")) await foto(page, s.tema, "link-codigo");
    await botao(page, "Confirmar").click();
    await page.getByLabel("Seu nome").fill("Marina Duarte");
    await botao(page, "Agendar").click();
    await page.getByRole("heading", { name: "Agendamento confirmado" }).waitFor({ timeout: 60_000 });
    await assentar(page);
    if (quer("link-pronto")) await foto(page, s.tema, "link-pronto");
  } finally {
    await ctx.close();
  }
}

/* ───────────────────────── Execução ───────────────────────── */

mkdirSync(TMP, { recursive: true });
// O next dev reescreve estes dois; no fim voltam como estavam.
const guardados = ["next-env.d.ts", "tsconfig.json"].filter((f) => existsSync(f)).map((f) => [f, readFileSync(f)]);

await recriarBanco();
const sql = postgres(DB, { max: 1, onnotice: () => {} });
const saloes = [];
for (const s of SALOES) saloes.push(await semear(sql, s));
await sql.end();
console.log("banco pronto");

const falhas = [];
const servidor = await subirServidor();
let browser;
try {
  browser = await chromium.launch();
  for (const s of saloes) {
    if (SO_TEMAS && !SO_TEMAS.includes(s.tema)) continue;
    console.log(s.tema);
    const quer = (t) => !SO_TELAS || SO_TELAS.includes(t);
    const doBolha = Object.fromEntries(Object.entries(TELAS_BOLHA).filter(([t]) => t !== "novo"));
    const todas = { ...TELAS, ...(s.tema === "bolha" ? doBolha : {}) };
    for (const t of TELAS_EXTRAS[s.tema] ?? []) todas[t] = TELAS_BOLHA[t];
    const telas = Object.entries(todas).filter(([t]) => quer(t));
    for (const [tela, preparar] of telas) {
      const ctx = await novoContexto(browser, s.token);
      const page = await ctx.newPage();
      page.setDefaultTimeout(30_000);
      try {
        await preparar(page, s);
        await foto(page, s.tema, tela);
      } catch (e) {
        falhas.push(`${s.tema}/${tela}: ${e.message.split("\n")[0]}`);
        await page.screenshot({ path: join(TMP, `erro-${s.tema}-${tela}.png`) }).catch(() => {});
      } finally {
        await ctx.close();
      }
    }
    if (["link", "link-servicos", "link-codigo", "link-pronto"].some(quer)) {
      const querPublico = (t) => quer(t) && (s.tema === "bolha" || t === "link");
      await publico(browser, s, querPublico).catch((e) => falhas.push(`${s.tema}/link público: ${e.message.split("\n")[0]}`));
    }
  }
} finally {
  await browser?.close();
  derrubar(servidor);
  for (const [f, conteudo] of guardados) writeFileSync(f, conteudo);
  rmSync(join(TMP, "preload.cjs"), { force: true });
  console.log("servidor e navegador encerrados");
}
if (falhas.length) {
  console.error("FALHAS:\n" + falhas.join("\n"));
  process.exitCode = 1;
}
