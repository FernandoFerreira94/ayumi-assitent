import { createHmac, randomInt, randomUUID } from "node:crypto";
import type postgres from "postgres";
import { todayStr } from "../../src/lib/dates";
import { expect, PAGE_TOUR_IDS } from "./fixtures";
import { semPilula } from "./sem-pilula";

/* Ajudantes dos e2e de equipe e gestão: salão com a Bia, login por papel e o menu do avatar. */

/** Abre o menu do avatar; antes da hidratação o botão não abre, então repete até abrir. */
export async function abrirMenu(page: import("@playwright/test").Page) {
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(async () => {
    await page.getByRole("button", { name: /^Abrir menu/ }).click({ timeout: 1000 });
    await expect(menu).toBeVisible({ timeout: 1000 });
  }).toPass();
  return menu;
}

export type Sql = ReturnType<typeof postgres>;

/**
 * Nome que nenhum outro teste usa. `Date.now()` não basta: os workers começam juntos e dois testes
 * podem pegar o mesmo milissegundo, e o banco reaproveitado guarda as Bias das rodadas anteriores.
 */
export function nomeUnico() {
  return `Bia ${randomUUID().slice(0, 8)}`;
}

/** A profissional `nome` do salão de quem está logado em `page` (pelo cookie da sessão), nunca de outro salão. */
export async function profissionalDoSalao(page: import("@playwright/test").Page, sql: Sql, nome: string) {
  const cookie = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token");
  const token = decodeURIComponent(cookie!.value).split(".")[0]!;
  const rows = await sql`select p.tenant_id, p.id from professionals p
    join memberships m on m.tenant_id = p.tenant_id
    join session s on s."userId" = m.user_id
    where s.token = ${token} and p.display_name = ${nome}`;
  expect(rows, `uma só "${nome}" no salão da dona`).toHaveLength(1);
  return { tid: rows[0]!.tenant_id as string, id: rows[0]!.id as string };
}

/**
 * Dona cadastra o profissional completo pela folha. Sem WhatsApp no ambiente de teste o convite "não chega", e o
 * token sai do link "Abrir WhatsApp". Devolve o token e o e-mail que o convite exige.
 */
export async function adicionarProfissional(page: import("@playwright/test").Page, nome: string) {
  const email = `${randomUUID()}@e2e.test`;
  await page.getByRole("button", { name: "Adicionar pessoa" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Como aparece na agenda").fill(nome);
  await sheet.getByLabel("Nome completo").fill(`${nome} Silva`);
  await sheet.getByLabel("Nascimento").fill("12041996");
  const fone = `119${randomInt(10_000_000, 99_999_999)}`;
  await sheet.getByLabel("WhatsApp", { exact: true }).fill(fone);
  await sheet.getByLabel("E-mail de acesso").fill(email);
  await sheet.getByRole("radio", { name: "Manicure" }).click();
  await sheet.getByRole("button", { name: "Salvar e enviar convite" }).click();
  await expect(sheet.getByText("Não chegou")).toBeVisible();
  const href = (await sheet.getByRole("link", { name: "Abrir WhatsApp" }).getAttribute("href")) ?? "";
  const token = decodeURIComponent(href).match(/\/convite\/([\w-]+)/)?.[1];
  expect(token).toBeTruthy();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  return { token: token!, email, phone: `+55${fone}` };
}

/** Login novo direto no banco (papel e profissional), com a entrada e o tour já vistos, num contexto próprio. */
export async function entrarComo(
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
  await sql`insert into memberships (user_id, tenant_id, role, professional_id, tour_done_at, onboarding_done_at, page_tours_seen)
    values (${uid}, ${tid}, ${role}, ${professionalId}, now(), now(), ${PAGE_TOUR_IDS})`;
  // Já passou do primeiro acesso; sem isto o app leva a /boas-vindas
  if (professionalId) await sql`update professionals set setup_done_at = now() where id = ${professionalId}`;
  const ctx = await browser.newContext();
  await semPilula(ctx);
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
export async function salaoComBia(page: import("@playwright/test").Page, sql: Sql, horaDona: string) {
  const nome = nomeUnico();
  await page.goto("/equipe");
  await adicionarProfissional(page, nome);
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
