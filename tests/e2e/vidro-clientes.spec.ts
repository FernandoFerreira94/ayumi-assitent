import AxeBuilder from "@axe-core/playwright";
import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { expect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { perfilCompleto } from "./perfil-salao";
import { motorSemDesenho, semWebGL2, vidroLigado } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);

// Conta com a chave do vidro só deste arquivo (ADMIN_USER_IDS em playwright.config.ts)
const CONTA = "e2e-vidro-clientes";
test.describe.configure({ mode: "serial" });

/** Estúdio novo com duas clientes. */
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

/** Abre a ficha da Maria: folha no celular, painel ao lado no computador. */
async function ficha(page: Page) {
  await page.goto("/clientes");
  await vidroLigado(page);
  await page.getByRole("button", { name: /^Maria Souza/ }).click();
  await expect(page.getByRole("button", { name: "Mais", exact: true })).toBeVisible({ timeout: 15_000 });
}
const mais = (page: Page) => page.getByRole("button", { name: "Mais", exact: true }).click();

test("Mais guarda Histórico, Editar e Excluir; Esc fecha só o menu", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  await ficha(page);
  await mais(page);
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem")).toHaveText(["Histórico", "Editar", "Excluir"]);
  await expect(menu).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  // A ficha continua aberta
  await expect(page.getByRole("button", { name: "Conversar", exact: true })).toBeVisible();

  await mais(page);
  await page.getByRole("menuitem", { name: "Histórico" }).click();
  const historico = page.getByRole("dialog", { name: "Histórico de Maria" });
  await expect(historico).toBeVisible();
  // Folha recém-aberta só passa a ouvir o Esc dois quadros depois; antes disso ele fecharia a ficha
  await historico.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.keyboard.press("Escape");
  await expect(historico).toHaveCount(0);
  await mais(page);
  await page.getByRole("menuitem", { name: "Editar" }).click();
  await expect(page.getByRole("dialog", { name: "Editar cliente" })).toBeVisible();
  await semRolagemLateral(page);
});

test("excluir só depois de segurar; soltar antes desiste", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  await ficha(page);
  await mais(page);
  await page.getByRole("menuitem", { name: "Excluir" }).click();
  const folha = page.getByRole("dialog", { name: "Excluir Maria Souza?" });
  const botao = folha.getByRole("button", { name: "Segure para excluir" });
  await expect(botao).toBeVisible();
  // A folha termina de subir antes de medir o botão
  await botao.click({ trial: true });
  await expect.poll(async () => (await new AxeBuilder({ page }).include(".segurar-excluir").analyze()).violations.map((v) => v.id)).toEqual([]);
  await botao.hover();
  await page.mouse.down();
  await page.waitForTimeout(500);
  await page.mouse.up();
  await expect(folha).toBeVisible();
  await expect(botao).toBeVisible();

  await botao.hover();
  await page.mouse.down();
  // O aviso também é lido em voz alta por um texto escondido: olha só o da tela
  await expect(page.getByRole("region", { name: "Avisos" }).getByText("Cliente excluído")).toBeVisible();
  await page.mouse.up();
  await expect(folha).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Maria Souza/ })).toHaveCount(0);
});

test("lista de espera em pílulas de vidro", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  await ficha(page);
  await page.getByRole("button", { name: "Colocar na lista" }).click();
  const folha = page.getByRole("dialog", { name: "Lista de espera" });
  await folha.getByRole("button", { name: "Unha em gel" }).click();
  await folha.getByRole("button", { name: "Ter", exact: true }).click();
  await expect(folha.getByRole("button", { name: "Ter", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(folha.getByRole("button", { name: "Qualquer dia" })).toHaveAttribute("aria-pressed", "false");
  await folha.getByRole("button", { name: "Colocar na lista" }).click();
  await expect(page.getByRole("region", { name: "Avisos" }).getByText("Maria entrou na lista de espera")).toBeVisible();
});

test("com o motor ligado, as pílulas viram vidro e respondem ao toque", async ({ page, context }) => {
  await motorSemDesenho(context);
  test.setTimeout(120_000); // WebGL em software no CI: cada toque espera a página
  await estudio(context);
  await ficha(page);
  await page.getByRole("button", { name: "Colocar na lista" }).click();
  const folha = page.getByRole("dialog", { name: "Lista de espera" });
  await expect(folha.locator(".chip-vidro[data-glass-ready]").first()).toBeVisible({ timeout: 40_000 });
  const ter = folha.getByRole("button", { name: "Ter", exact: true });
  await ter.click({ timeout: 40_000 });
  await expect(ter).toHaveAttribute("aria-pressed", "true", { timeout: 20_000 });
});
