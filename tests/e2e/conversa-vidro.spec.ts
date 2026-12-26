import AxeBuilder from "@axe-core/playwright";
import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Locator, Page } from "@playwright/test";
import postgres from "postgres";
import { expect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { weekdayOf } from "../../src/features/hours/slots";
import { addDays, todayStr } from "../../src/lib/dates";
import { perfilCompleto } from "./perfil-salao";
import { motorSemDesenho, semWebGL2 } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);

// Conta com a chave do vidro, a mesma do vidro-ajustes: a fila (umPorVez) nunca roda dois testes de vidro juntos
const CONTA = "e2e-vidro-ajustes";
test.describe.configure({ mode: "serial" });

/** Primeiro dia útil depois de hoje: no domingo a grade do Quando? ficaria vazia. */
function diaUtil() {
  let d = addDays(todayStr(), 1);
  while (weekdayOf(d) === 0) d = addDays(d, 1);
  return d;
}
const DIA = diaUtil();

/** Estúdio novo com duas clientes; a Ana tem horário marcado amanhã. */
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
    select ${id}, c.id, s.id, ${`${DIA}T09:00:00-03:00`}, ${`${DIA}T10:00:00-03:00`}, 12000, 'confirmed', null
    from clients c, services s where c.tenant_id = ${id} and c.name = 'Ana Lima' and s.tenant_id = ${id} and s.name = 'Unha em gel'`;
  await sql`insert into appointment_services (appointment_id, tenant_id, service_id, position, price_cents, duration_min)
    select id, tenant_id, service_id, 0, 12000, 60 from appointments where tenant_id = ${id}`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${CONTA})`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
  return id as string;
}

/** Primeiro toque depois de abrir a página: pode chegar antes de ela ficar interativa, então repete até `alvo` aparecer. */
const abre = (botao: Locator, alvo: Locator) =>
  expect(async () => {
    if (!(await alvo.isVisible())) await botao.click({ timeout: 2000 });
    await expect(alvo).toBeVisible({ timeout: 2000 });
  }).toPass();

const semRolagemLateral = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

/** Altura da peça depois que a folha termina de subir. */
async function parado(peca: Locator) {
  let antes = NaN;
  await expect
    .poll(async () => {
      const y = (await peca.boundingBox())!.y;
      const igual = Math.abs(y - antes) < 0.5;
      antes = y;
      return igual;
    }, { intervals: [300], timeout: 30_000 })
    .toBe(true);
  return antes;
}

/** Trinta mensagens trocadas com a Maria. */
async function recados(tenant: string) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`insert into messages (tenant_id, client_id, direction, body, kind, created_at)
    select ${tenant}, c.id, case when n % 2 = 0 then 'in' else 'out' end, 'Recado ' || n || ' fim', 'manual', now() - (31 - n) * interval '1 minute'
    from clients c, generate_series(1, 30) n where c.tenant_id = ${tenant} and c.name = 'Maria Souza'`;
  await sql.end();
}

test("conversa em uma peça só: as mensagens passam por trás do campo e o Enviar acende", async ({ page, context }) => {
  await semWebGL2(context);
  const tenant = await estudio(context);
  await recados(tenant);
  await page.goto("/clientes");
  const conversa = page.getByRole("dialog", { name: "Maria Souza" });
  await abre(page.getByRole("button", { name: "Conversa com Maria Souza" }), conversa);
  const campo = conversa.getByLabel("Mensagem para Maria Souza");
  // Abre no fim: a última mensagem inteira acima do campo
  const ultima = conversa.getByText("Recado 30 fim");
  await expect(ultima).toBeInViewport({ ratio: 1 });
  const acima = async () => (await ultima.boundingBox())!.y + (await ultima.boundingBox())!.height <= (await conversa.locator(".corpo-conversa").boundingBox())!.y;
  await expect.poll(acima).toBe(true);
  // Rolando para cima, as mensagens seguem por trás do campo, que não sai do lugar
  const antes = await parado(campo);
  for (const recado of ["Recado 12 fim", "Recado 1 fim", "Recado 30 fim"]) {
    await conversa.getByText(recado).scrollIntoViewIfNeeded();
    await page.waitForTimeout(200);
    expect(Math.abs((await campo.boundingBox())!.y - antes)).toBeLessThan(2);
  }

  const enviar = conversa.getByRole("button", { name: "Enviar" });
  await expect(enviar).toBeDisabled();
  await campo.fill("Oi, Maria!\nTudo certo?");
  await expect(enviar).toBeEnabled();
  // O campo cresceu: a última mensagem sobe junto
  await expect.poll(acima).toBe(true);
  await enviar.click();
  await expect(conversa.getByRole("alert")).toContainText("Não enviada.");
  await expect(conversa.getByRole("alert")).toBeInViewport({ ratio: 1 });
  await semRolagemLateral(page);
});

test("com o motor ligado, o campo não sai do lugar e a conversa não passa do fim", async ({ page, context }) => {
  await motorSemDesenho(context);
  test.setTimeout(120_000); // WebGL em software no CI
  const tenant = await estudio(context);
  await recados(tenant);
  await page.goto("/clientes");
  const conversa = page.getByRole("dialog", { name: "Maria Souza" });
  await abre(page.getByRole("button", { name: "Conversa com Maria Souza" }), conversa);
  const corpo = conversa.locator(".corpo-conversa");
  await expect(corpo).toHaveAttribute("data-glass-ready", /.*/, { timeout: 40_000 });
  const antes = await parado(corpo);
  await conversa.getByText("Recado 1 fim").scrollIntoViewIfNeeded();
  // Rola até o limite: o vidro não pode criar espaço vazio depois do campo
  await conversa.locator("[aria-live=polite]").evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await page.waitForTimeout(500);
  expect(Math.abs((await corpo.boundingBox())!.y - antes)).toBeLessThan(2);
});

test("entrar: o aparelho da conta com a chave vê o vidro, e o formulário funciona igual", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  await page.goto("/ajustes/suporte");
  await expect.poll(async () => (await context.cookies()).some((c) => c.name === "bubbly-vidro" && c.value === "1")).toBe(true);
  await context.clearCookies({ name: "better-auth.session_token" });
  await page.goto("/login");
  const email = page.getByLabel("E-mail", { exact: true });
  await abre(page.getByRole("button", { name: "Continuar com e-mail" }), email);
  await expect(page.locator(".campo-vidro")).toHaveCount(2);
  const lembrar = page.getByRole("checkbox", { name: "Lembrar meu e-mail" });
  await expect(page.locator(".lembrar-vidro")).toBeVisible();
  // Caixa na altura do texto
  const meio = (b: { y: number; height: number } | null) => b!.y + b!.height / 2;
  expect(Math.abs(meio(await lembrar.boundingBox()) - meio(await page.getByText("Lembrar meu e-mail").boundingBox()))).toBeLessThan(2);
  const vai = () => page.evaluate(() => new FormData(document.querySelector("form")!).get("remember"));
  await expect(lembrar).toBeChecked();
  expect(await vai()).toBe("on");
  await page.getByText("Lembrar meu e-mail").click();
  await expect(lembrar).not.toBeChecked();
  expect(await vai()).toBeNull();
  await email.fill("ninguem@e2e.test");
  await page.getByLabel("Senha", { exact: true }).fill("errada-123");
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(page.getByLabel("Senha", { exact: true })).toHaveValue("errada-123");
  expect((await new AxeBuilder({ page }).include("form").analyze()).violations.map((v) => v.id)).toEqual([]);
  await semRolagemLateral(page);
});
