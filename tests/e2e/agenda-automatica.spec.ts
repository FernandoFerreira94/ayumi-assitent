import { expect as baseExpect } from "@playwright/test";
import postgres from "postgres";
import { test } from "./fixtures";
import { addDays, todayStr } from "../../src/lib/dates";
import type { Page } from "@playwright/test";

const expect = baseExpect.configure({ timeout: 15_000 });
// Individual é o único plano que tem a Agenda automática nesta fase
test.use({ plano: "individual" });

// Em paralelo, o mesmo processo pode voltar a este arquivo depois do afterAll: a conexão abre a cada grupo
let sql: postgres.Sql;
test.beforeAll(() => {
  sql = postgres(process.env.DATABASE_URL!, { max: 1 });
});
test.afterAll(async () => {
  await sql.end();
});

/** Conta do teste, liberada e com WhatsApp. */
async function liberada(page: Page) {
  const user = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token")!;
  const token = decodeURIComponent(user.value).split(".")[0]!;
  const [{ tenant_id: tid }] = await sql`select m.tenant_id from memberships m join session s on s."userId" = m.user_id where s.token = ${token}`;
  await sql`update tenants set addon_agenda_automatica = true, whatsapp_instance = ${"e2e-ia-" + tid} where id = ${tid}`;
  // Só liga (nunca desliga): os outros testes não dependem da chave geral
  await sql`insert into platform_ai_agent (enabled) values (true) on conflict (id) do update set enabled = true`;
  return tid as string;
}

test("liga a IA em Ajustes depois que a conta é liberada", async ({ page }) => {
  await page.goto("/ajustes?aba=atendimento");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  await expect(page.getByRole("link", { name: /Agenda automática/ })).toHaveCount(0);

  const tid = await liberada(page);

  await page.goto("/ajustes?aba=atendimento");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  await page.getByRole("link", { name: /Agenda automática/ }).click();
  const main = page.getByRole("switch", { name: "A IA atende no WhatsApp" });
  await expect(main).toHaveAttribute("aria-checked", "false");
  // Primeira vez: propõe testar antes. O toque repete até a página responder
  const now = page.getByRole("button", { name: "Ligar agora" });
  await expect(async () => {
    if (!(await now.isVisible())) await main.click({ timeout: 2000 });
    await expect(now).toBeVisible({ timeout: 2000 });
  }).toPass();
  await now.click();
  await expect.poll(async () => (await sql`select enabled from ai_agent_config where tenant_id = ${tid}`)[0]?.enabled).toBe(true);
  await page.reload();
  await expect(main).toHaveAttribute("aria-checked", "true");
});

test("testa a IA no app: propõe, confirma e a agenda continua vazia", async ({ page }) => {
  const tid = await liberada(page);
  // Daqui a 3 dias, pulando o domingo (em que a IA não propõe horário): sem isso o teste falha às quintas
  let day = addDays(todayStr(), 3);
  if (new Date(`${day}T12:00:00Z`).getUTCDay() === 0) day = addDays(day, 1);
  await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'AAA Limpeza', 60, 12000)`;
  await sql`delete from working_hours where tenant_id = ${tid}`;
  await sql`insert into working_hours (tenant_id, professional_id, weekday, opens, closes)
    select ${tid}, p.id, w, '09:00', '18:00' from professionals p, generate_series(0, 6) w where p.tenant_id = ${tid}`;
  const count = async () => (await sql`select count(*)::int n from appointments where tenant_id = ${tid}`)[0]!.n;
  const before = await count();

  await page.goto("/ajustes/agenda-automatica");
  const sheet = page.getByRole("dialog", { name: "Testar a IA" });
  await expect(async () => {
    if (!(await sheet.isVisible())) await page.getByRole("button", { name: "Testar a IA" }).click({ timeout: 2000 });
    await expect(sheet).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect(sheet.getByText("Teste: nada é gravado nem enviado")).toBeVisible();
  const field = sheet.getByRole("textbox", { name: "Mensagem de teste" });
  await field.fill(`quero limpeza ${day} 10:00`);
  await field.press("Enter");
  await expect(sheet.getByText(/Posso confirmar\?/)).toBeVisible();
  await field.fill("sim");
  await field.press("Enter");
  await expect(sheet.getByText("No WhatsApp, este horário seria marcado agora.")).toBeVisible();
  await expect(field).toBeInViewport();
  expect(await count()).toBe(before);
});

test("na conversa, assumir e devolver trocam quem atende", async ({ page }) => {
  const tid = await liberada(page);
  await sql`insert into ai_agent_config (tenant_id, enabled) values (${tid}, true) on conflict (tenant_id) do update set enabled = true`;
  const [{ id }] = await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, 'Zélia Teste', '+5511955554444') returning id`;
  await sql`insert into messages (tenant_id, client_id, direction, kind, body) values (${tid}, ${id}, 'out', 'ai', 'Tenho às 10h.')`;
  const state = async () => (await sql`select state from ai_conversations where client_id = ${id}`)[0]?.state;

  await page.goto("/clientes");
  const chat = page.getByRole("dialog", { name: "Zélia Teste" });
  await expect(async () => {
    if (!(await chat.isVisible())) await page.getByRole("button", { name: "Conversa com Zélia Teste" }).click({ timeout: 2000 });
    await expect(chat).toBeVisible({ timeout: 2000 });
  }).toPass();
  await expect(chat.getByText("Pela IA")).toBeVisible();
  await chat.getByRole("button", { name: "Assumir conversa" }).click();
  await expect(chat.getByText("Você está atendendo")).toBeVisible();
  expect(await state()).toBe("human");
  await chat.getByRole("button", { name: "Devolver para a IA" }).click();
  await expect(chat.getByText("IA atendendo")).toBeVisible();
  expect(await state()).toBe("ai");
});
