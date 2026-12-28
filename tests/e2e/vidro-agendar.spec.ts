import AxeBuilder from "@axe-core/playwright";
import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { expect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { weekdayOf } from "../../src/features/hours/slots";
import { addDays, todayStr } from "../../src/lib/dates";
import { preencheAgendar } from "./agendar";
import { perfilCompleto } from "./perfil-salao";
import { motorSemDesenho, semWebGL2, vidroLigado } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);

// Conta com a chave do vidro só deste arquivo (ADMIN_USER_IDS em playwright.config.ts)
const CONTA = "e2e-vidro-agendar";
test.describe.configure({ mode: "serial" });

/** Primeiro dia útil depois de hoje: no domingo a grade do Quando? ficaria vazia. */
function diaUtil() {
  let d = addDays(todayStr(), 1);
  while (weekdayOf(d) === 0) d = addDays(d, 1);
  return d;
}
const DIA = diaUtil();

/** Estúdio novo com duas clientes; a Ana tem 09:00 reservado, esperando o sinal. */
async function estudio(context: BrowserContext) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const token = randomUUID().replace(/-/g, "");
  await sql`delete from tenants where id in (select tenant_id from memberships where user_id = ${CONTA})`;
  await sql`insert into "user" (id, name, email, "emailVerified")
    values (${CONTA}, 'Dono', ${`${CONTA}@e2e.test`}, true) on conflict (id) do nothing`;
  const p = perfilCompleto("Dono");
  const [{ id }] = await sql`insert into tenants (name, owner_name, business_phone, segments, plan, billing_test, trial_ends_at, monthly_goal_cents)
    values ('Estúdio Vidro', ${p.ownerName}, ${p.businessPhone}, ${p.segments}, 'individual', true, now() + interval '30 hours', 500000) returning id`;
  await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at, page_tours_seen)
    values (${CONTA}, ${id}, now(), now(), ${PAGE_TOUR_IDS})`;
  await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${id}, 'Pé e mão', 90, 8000), (${id}, 'Unha em gel', 60, 12000)`;
  await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Maria Souza', '+5511900000073'), (${id}, 'Ana Lima', '+5511900000074')`;
  await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status, deposit_requested_cents)
    select ${id}, c.id, s.id, ${`${DIA}T09:00:00-03:00`}, ${`${DIA}T10:00:00-03:00`}, 12000, 'pending_confirmation', 3600
    from clients c, services s where c.tenant_id = ${id} and c.name = 'Ana Lima' and s.tenant_id = ${id} and s.name = 'Unha em gel'`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${CONTA})`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
}

const semRolagemLateral = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

/** Abre o agendar no dia de teste e para onde pedir. */
async function agendar(page: Page, { motor = false, ...o }: { hora?: string; ateQuando?: boolean; motor?: boolean }) {
  await page.goto(`/calendario?d=${DIA}`);
  // O toque pode chegar antes de a página responder; com o motor em software (CI), cada tentativa demora mais
  const lento = motor ? 5 : 1;
  await expect(async () => {
    await page.getByRole("button", { name: "Agendar", exact: true }).first().click({ timeout: 1000 * lento });
    await expect(page.getByRole("heading", { name: "Para quem?" })).toBeVisible({ timeout: 2000 * lento });
  }).toPass({ timeout: motor ? 45_000 : 20_000 });
  const folha = await preencheAgendar(page, { cliente: /Maria Souza/, servicos: [/Unha em gel/], ...o });
  // O botão final ignora toques nos primeiros 500 ms depois de ligar
  if (!o.ateQuando) {
    await expect(botao(page)).toBeEnabled();
    await page.waitForTimeout(600);
  }
  return folha;
}
const botao = (page: Page) => page.locator(".agendar-vidro");

test("Agendar, Agendado e Ver na agenda no mesmo botão", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  const folha = await agendar(page, { hora: "14:00" });
  await expect(botao(page)).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => (await new AxeBuilder({ page }).include(".agendar-vidro").analyze()).violations.map((v) => v.id)).toEqual([]);
  await semRolagemLateral(page);
  await botao(page).click();
  await expect(page.getByRole("heading", { name: /^Agendado/ })).toBeVisible({ timeout: 15_000 });
  await expect(botao(page)).toHaveAccessibleName(/Ver na agenda/);
  await expect(botao(page)).toBeInViewport({ ratio: 1 });
  await botao(page).click();
  await expect(folha).toHaveCount(0);
  await expect(page.getByText("Maria Souza").first()).toBeVisible();
});

test("horário ocupado leva a escolher outro", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  const folha = await agendar(page, { hora: "14:00" });
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
    select tenant_id, client_id, service_id, ${`${DIA}T14:00:00-03:00`}, ${`${DIA}T15:00:00-03:00`}, 12000, 'confirmed'
    from appointments where tenant_id in (select tenant_id from memberships where user_id = ${CONTA}) limit 1`;
  await sql.end();
  await botao(page).click();
  await expect(page.getByRole("heading", { name: "Não deu para agendar" })).toBeVisible({ timeout: 15_000 });
  await expect(botao(page)).toContainText("Escolher outro horário");
  await botao(page).click();
  await expect(folha.getByRole("heading", { name: "Quando?" })).toBeVisible();
});

test("horário reservado: folha solta com X; Outro dia recolhe ao escolher", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  const folha = await agendar(page, { ateQuando: true });
  await folha.getByRole("button", { name: /^09:00\s*Reservado/ }).click();
  const aviso = page.getByRole("dialog", { name: /Horário reservado para Ana/ });
  await expect(aviso.getByRole("button", { name: "Manter a reserva" })).toBeInViewport({ ratio: 1 });
  await aviso.getByRole("button", { name: "Fechar" }).first().click();
  await expect(aviso).toHaveCount(0);
  await expect(folha.getByRole("heading", { name: "Quando?" })).toBeVisible();

  await page.goto(`/calendario?d=${DIA}`);
  await page.getByRole("button", { name: "Bloquear" }).first().click();
  // O botão do calendário mostra "Outro dia" ou a data escolhida (no sábado o DIA é segunda): acha pelo que ele abre
  const outro = page.getByRole("group", { name: "Dia" }).locator("button[aria-expanded]").first();
  await outro.click();
  await page.locator(".calendario-vidro").getByRole("button", { name: /^28,/ }).first().click();
  await expect(page.locator(".calendario-vidro").first()).not.toBeInViewport();
  await semRolagemLateral(page);
});

test("etapas: o passo atual anda e os feitos ficam marcados", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  await page.goto(`/calendario?d=${DIA}`);
  await vidroLigado(page);
  const etapas = page.getByRole("list", { name: /^Passo \d de 4$/ });
  // O toque pode chegar antes de a página responder
  await expect(async () => {
    await page.getByRole("button", { name: "Agendar", exact: true }).first().click({ timeout: 1000 });
    await expect(etapas).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(etapas.locator('[aria-current="step"]')).toContainText("Cliente");
  await page.getByRole("dialog").getByRole("button", { name: /Maria Souza/ }).last().click();
  await expect(etapas.locator('[aria-current="step"]')).toContainText("Serviço");
  await expect(etapas.getByRole("listitem").first()).toContainText("Concluída");
});

test("com o motor ligado: a onda passa e revela o resultado", async ({ page, context }) => {
  await motorSemDesenho(context);
  test.setTimeout(120_000);
  await estudio(context);
  await agendar(page, { hora: "14:00", motor: true });
  await expect(page.locator(".agendar-vidro[data-glass-ready]")).toBeVisible({ timeout: 30_000 });
  await botao(page).click();
  await expect(page.getByRole("heading", { name: /^Agendado/ })).toBeVisible({ timeout: 40_000 });
  await expect(botao(page)).toHaveAccessibleName(/Ver na agenda/);
});

test("nome longo não alarga o resumo nem encolhe o Voltar", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update clients set name = 'Maria Souza Fernanda de Albuquerque Cavalcanti'
    where name = 'Maria Souza' and tenant_id in (select tenant_id from memberships where user_id = ${CONTA})`;
  await sql.end();
  await page.setViewportSize({ width: 320, height: 568 });
  const folha = await agendar(page, { ateQuando: true });
  await folha.getByRole("button", { name: /^14:00/ }).first().click();
  await expect(folha.getByRole("button", { name: /^Quando:/ })).toBeInViewport({ ratio: 1 });
  await expect(folha.getByRole("button", { name: /^Cliente:/ })).toBeInViewport({ ratio: 1 });
  expect((await folha.getByRole("button", { name: "Voltar" }).boundingBox())!.width).toBeGreaterThanOrEqual(44);
});
