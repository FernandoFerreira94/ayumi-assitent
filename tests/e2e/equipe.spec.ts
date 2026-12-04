import { createHmac, randomUUID } from "node:crypto";
import postgres from "postgres";
import { todayStr } from "../../src/lib/dates";
import { expect, test } from "./fixtures";

test("dona adiciona profissional, gera o convite e desativa", async ({ page }) => {
  await page.goto("/ajustes");
  await page.getByRole("link", { name: /Equipe/ }).click();
  await expect(page.getByRole("heading", { name: "Equipe" })).toBeVisible();

  await page.getByRole("button", { name: "Adicionar profissional" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: "Nome" }).fill("Bia Souza");
  await sheet.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(page.getByText("Profissional adicionado")).toBeVisible();

  const row = page.getByRole("button", { name: /Bia Souza/ });
  await expect(row).toContainText(/sem acesso ao app/i);
  await row.click();
  await sheet.getByRole("button", { name: "Convidar para o app" }).click();
  await expect(sheet.getByText(/\/convite\//)).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Mandar pelo WhatsApp" })).toBeVisible();

  await sheet.getByRole("button", { name: "Desativar profissional" }).click();
  await expect(page.getByText("Profissional desativado: Bia Souza")).toBeVisible();
});

test("convite que não existe mostra o erro sem vazar nada", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`/convite/${"a".repeat(43)}`);
  // filter: o anunciador de rota do Next também é um role="alert"
  await expect(page.getByRole("alert").filter({ hasText: "convite não é válido" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toHaveCount(0);
  await ctx.close();
});

test("dona convida, a profissional entra e vê só a própria agenda", async ({ page, browser }) => {
  const nome = nomeUnico();
  // Dona: adiciona a profissional e gera o convite
  await page.goto("/ajustes/equipe");
  await page.getByRole("button", { name: "Adicionar profissional" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: "Nome" }).fill(nome);
  await sheet.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(page.getByText("Profissional adicionado")).toBeVisible();
  await page.getByRole("button", { name: new RegExp(nome) }).click();
  await sheet.getByRole("button", { name: "Convidar para o app" }).click();
  const link = (await sheet.getByText(/\/convite\//).textContent()) ?? "";
  const token = link.match(/\/convite\/([\w-]+)/)?.[1];
  expect(token).toBeTruthy();

  // Um atendimento de hoje para cada uma (a dona fica com a profissional padrão do salão)
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { tid, id: bia } = await profissionalDoSalao(page, sql, nome);
  const [{ id: dona }] = await sql`select default_professional_id(${tid}) as id`;
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'Corte', 60, 8000) returning id`;
  const tail = String(Date.now()).slice(-8);
  const cliente = async (n: string, fone: string) =>
    (await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, ${n}, ${fone}) returning id`)[0]!.id;
  const cDona = await cliente("Cliente da Dona", "+55119" + tail);
  const cBia = await cliente("Cliente da Bia", "+55118" + tail);
  const hoje = todayStr();
  const marca = async (cli: string, prof: string, h: string) => {
    const ini = `${hoje}T${h}:00:00-03:00`;
    const fim = `${hoje}T${h}:50:00-03:00`;
    // Banco de teste reaproveitado: libera o horário que uma rodada anterior deixou ocupado
    await sql`update appointments set status = 'cancelled'
      where professional_id = ${prof} and status <> 'cancelled'
        and tstzrange(starts_at, blocked_until) && tstzrange(${ini}::timestamptz, ${fim}::timestamptz)`;
    await sql`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${tid}, ${cli}, ${svc}, ${prof}, ${ini}, ${fim}, 8000, 'confirmed')`;
  };
  await marca(cDona, dona, "10");
  await marca(cBia, bia, "11");

  // Profissional: conta nova, logada, abre o convite e confirma
  const uid = randomUUID();
  const sessao = randomUUID().replace(/-/g, "");
  await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, ${nome}, ${uid + "@e2e.test"}, true)`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${sessao}, ${uid})`;
  const ctx = await browser.newContext();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(sessao).digest("base64");
  await ctx.addCookies([
    {
      name: "better-auth.session_token",
      value: encodeURIComponent(`${sessao}.${sig}`),
      domain: "localhost",
      path: "/",
    },
  ]);
  const pro = await ctx.newPage();
  await pro.goto(`/convite/${token}`);
  await expect(pro.getByText("Entrar na equipe de Estúdio E2E?")).toBeVisible();
  await pro.getByRole("button", { name: "Entrar na equipe" }).click();
  await pro.waitForURL(/\/agenda/);
  // O tour da primeira vez fica de fora deste teste
  await sql`update memberships set tour_done_at = now() where user_id = ${uid}`;
  await sql.end();

  // Só a agenda dela: a cliente dela aparece, a da dona não; sem filtro "Todas" e sem Financeiro
  await pro.goto("/agenda");
  await expect(pro.getByText("Cliente da Bia").first()).toBeVisible();
  await expect(pro.getByText("Cliente da Dona")).toHaveCount(0);
  await expect(pro.getByRole("button", { name: "Todos" })).toHaveCount(0);
  await pro.goto("/financeiro");
  await expect(pro).not.toHaveURL(/\/financeiro/);

  // A dona continua vendo o salão todo
  await page.goto("/agenda");
  await expect(page.getByText("Cliente da Dona").first()).toBeVisible();
  await expect(page.getByText("Cliente da Bia").first()).toBeVisible();
  await ctx.close();
});

/* ───────────── segmento 1: gerente, clientes da profissional e comissão ───────────── */

type Sql = ReturnType<typeof postgres>;

/**
 * Nome que nenhum outro teste usa. `Date.now()` não basta: os workers começam juntos e dois testes
 * podem pegar o mesmo milissegundo, e o banco reaproveitado guarda as Bias das rodadas anteriores.
 */
function nomeUnico() {
  return `Bia ${randomUUID().slice(0, 8)}`;
}

/** A profissional `nome` do salão de quem está logado em `page` (pelo cookie da sessão), nunca de outro salão. */
async function profissionalDoSalao(page: import("@playwright/test").Page, sql: Sql, nome: string) {
  const cookie = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token");
  const token = decodeURIComponent(cookie!.value).split(".")[0]!;
  const rows = await sql`select p.tenant_id, p.id from professionals p
    join memberships m on m.tenant_id = p.tenant_id
    join session s on s."userId" = m.user_id
    where s.token = ${token} and p.display_name = ${nome}`;
  expect(rows, `uma só "${nome}" no salão da dona`).toHaveLength(1);
  return { tid: rows[0]!.tenant_id as string, id: rows[0]!.id as string };
}

/** Login novo direto no banco (papel e profissional), com a entrada e o tour já vistos, num contexto próprio. */
async function entrarComo(
  browser: import("@playwright/test").Browser,
  sql: Sql,
  tid: string,
  role: "admin" | "professional",
  professionalId: string | null,
  nome: string,
) {
  const uid = randomUUID();
  const sessao = randomUUID().replace(/-/g, "");
  await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, ${nome}, ${uid + "@e2e.test"}, true)`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${sessao}, ${uid})`;
  await sql`insert into memberships (user_id, tenant_id, role, professional_id, tour_done_at, onboarding_done_at)
    values (${uid}, ${tid}, ${role}, ${professionalId}, now(), now())`;
  const ctx = await browser.newContext();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(sessao).digest("base64");
  await ctx.addCookies([
    {
      name: "better-auth.session_token",
      value: encodeURIComponent(`${sessao}.${sig}`),
      domain: "localhost",
      path: "/",
    },
  ]);
  return ctx;
}

/**
 * Dona adiciona a Bia pela tela; o banco ganha um serviço e uma cliente atendida por cada uma (hoje).
 * `horaDona` é diferente em cada teste: os testes rodam em paralelo no mesmo salão e a agenda da dona
 * não aceita dois atendimentos no mesmo horário (appointments_no_overlap).
 */
async function salaoComBia(page: import("@playwright/test").Page, sql: Sql, horaDona: string) {
  const nome = nomeUnico();
  await page.goto("/ajustes/equipe");
  await page.getByRole("button", { name: "Adicionar profissional" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: "Nome" }).fill(nome);
  await sheet.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(page.getByText("Profissional adicionado")).toBeVisible();
  const { tid, id: bia } = await profissionalDoSalao(page, sql, nome);
  const [{ id: dona }] = await sql`select default_professional_id(${tid}) as id`;
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'Corte', 60, 8000) returning id`;
  const tail = String(Date.now()).slice(-8);
  const cliente = async (n: string, fone: string) =>
    (await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, ${n}, ${fone}) returning id`)[0]!.id;
  const hoje = todayStr();
  const marca = async (cli: string, prof: string, h: string) => {
    const ini = `${hoje}T${h}:00:00-03:00`;
    const fim = `${hoje}T${h}:50:00-03:00`;
    // Banco de teste reaproveitado: libera o horário que uma rodada anterior deixou ocupado
    await sql`update appointments set status = 'cancelled'
      where professional_id = ${prof} and status <> 'cancelled'
        and tstzrange(starts_at, blocked_until) && tstzrange(${ini}::timestamptz, ${fim}::timestamptz)`;
    await sql`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${tid}, ${cli}, ${svc}, ${prof}, ${ini}, ${fim}, 8000, 'confirmed')`;
  };
  await marca(await cliente("Cliente da Dona", "+55119" + tail), dona, horaDona);
  await marca(await cliente("Cliente da Bia", "+55118" + tail), bia, "11");
  return { nome, tid: tid as string, bia: bia as string };
}

test("dona convida uma gerente: ela vê a agenda de todas, sem Financeiro e sem Recursos", async ({ page, browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await salaoComBia(page, sql, "13");

  // Dona: Convidar gerente gera o link
  await page.goto("/ajustes/equipe");
  await page.getByRole("button", { name: "Convidar gerente" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Gerar link de convite" }).click();
  const link = (await sheet.getByText(/\/convite\//).textContent()) ?? "";
  const token = link.match(/\/convite\/([\w-]+)/)?.[1];
  expect(token).toBeTruthy();

  // Gerente: conta nova aceita o convite
  const uid = randomUUID();
  const sessao = randomUUID().replace(/-/g, "");
  await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, 'Luana', ${uid + "@e2e.test"}, true)`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${sessao}, ${uid})`;
  const ctx = await browser.newContext();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(sessao).digest("base64");
  await ctx.addCookies([
    {
      name: "better-auth.session_token",
      value: encodeURIComponent(`${sessao}.${sig}`),
      domain: "localhost",
      path: "/",
    },
  ]);
  const ger = await ctx.newPage();
  await ger.goto(`/convite/${token}`);
  await ger.getByRole("button", { name: "Entrar na equipe" }).click();
  await ger.waitForURL(/\/agenda/);
  await sql`update memberships set tour_done_at = now() where user_id = ${uid}`;
  const [{ role }] = await sql`select role from memberships where user_id = ${uid}`;
  expect(role).toBe("admin");
  await sql.end();

  await ger.goto("/agenda");
  await expect(ger.getByText("Cliente da Dona").first()).toBeVisible();
  await expect(ger.getByText("Cliente da Bia").first()).toBeVisible();
  await ger.goto("/financeiro");
  await expect(ger).not.toHaveURL(/\/financeiro/);
  await ger.goto("/ajustes/recursos");
  await expect(ger).not.toHaveURL(/\/ajustes\/recursos/);
  // Na Equipe, a gerente vê nomes e selos, sem vínculo nem valores
  await ger.goto("/ajustes/equipe");
  await expect(ger.getByText(/Luana/).first()).toBeVisible();
  await expect(ger.getByText(/Parceria|CLT|R\$/)).toHaveCount(0);
  await ctx.close();
});

test("profissional vê só as clientes dela; com o recurso ligado, vê todas", async ({ page, browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { tid, bia, nome } = await salaoComBia(page, sql, "15");
  const ctx = await entrarComo(browser, sql, tid, "professional", bia, nome);
  await sql.end();
  const pro = await ctx.newPage();

  await pro.goto("/clientes");
  await expect(pro.getByText("Cliente da Bia").first()).toBeVisible();
  await expect(pro.getByText("Cliente da Dona")).toHaveCount(0);

  // Dona liga "Profissional vê todos os clientes" em Ajustes > Recursos
  await page.goto("/ajustes");
  await page.getByRole("link", { name: /Recursos do estabelecimento/ }).click();
  await expect(page.getByText("Seu plano")).toBeVisible();
  const todas = page.getByRole("switch", { name: "Profissional vê todos os clientes" });
  await expect(todas).toHaveAttribute("aria-checked", "false");
  await todas.click();
  await expect(page.getByText("Cada profissional vê todos os clientes")).toBeVisible();

  await pro.goto("/clientes");
  await expect(pro.getByText("Cliente da Dona").first()).toBeVisible();
  await expect(pro.getByText("Cliente da Bia").first()).toBeVisible();
  await ctx.close();
});

test("dona liga a comissão, define a Bia como parceira com 30% e vê Este mês", async ({ page }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome, bia } = await salaoComBia(page, sql, "17");

  // Salão novo do teste: a comissão começa desligada; confere antes de clicar (o switch alterna)
  await page.goto("/ajustes/recursos");
  const comissao = page.getByRole("switch", { name: "Comissão automática" });
  await expect(comissao).toHaveAttribute("aria-checked", "false");
  await comissao.click();
  await expect(page.getByText("Comissão automática ligada")).toBeVisible();
  await expect(comissao).toHaveAttribute("aria-checked", "true");

  await page.goto("/ajustes/equipe");
  await page.getByRole("button", { name: new RegExp(nome) }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("radio", { name: /Parceria/ }).check();
  await sheet.getByLabel("Parte do estabelecimento").fill("30");
  await expect(sheet.getByText("fica com 70% do valor recebido de cada atendimento.")).toBeVisible();
  await expect(sheet.getByRole("note")).toContainText("recalcula o mês inteiro");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Vínculo salvo")).toBeVisible();
  await expect(page.getByRole("button", { name: new RegExp(nome) })).toContainText("Parceria · estabelecimento 30%");

  const [p] = await sql`select bond, salon_pct, terms_saved_at from professionals where id = ${bia}`;
  await sql.end();
  expect(p).toMatchObject({ bond: "partner", salon_pct: "30.00" });
  expect(p!.terms_saved_at).not.toBeNull();

  await page.getByRole("button", { name: new RegExp(nome) }).click();
  const mes = sheet.getByRole("region", { name: /Este mês/ });
  await expect(mes).toContainText(/A pagar a Bia/);
  await expect(mes).toContainText("Parte do estabelecimento (30%)");
});
