import AxeBuilder from "@axe-core/playwright";
import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { addDays, todayStr } from "../../src/lib/dates";
import { expect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { perfilCompleto } from "./perfil-salao";
import { motorSemDesenho, semWebGL2 } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);

// Conta com a chave do vidro só deste arquivo (ADMIN_USER_IDS em playwright.config.ts)
const CONTA = "e2e-vidro-atende";
test.describe.configure({ mode: "serial" });

const COMECOU = new Date(Date.now() - 10 * 60_000);
const diaSP = (d: Date) => d.toLocaleDateString("sv", { timeZone: "America/Sao_Paulo" });

/** Estúdio novo com um horário amanhã e outro em andamento. */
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
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${id}, 'Pé e mão', 90, 8000), (${id}, 'Unha em gel', 60, 12000), (${id}, 'Escova', 45, 6000) returning id`;
  const [{ id: cli }] =
    await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Maria Souza', '+5511900000072') returning id`;
  const [{ id: lixa }] = await sql`insert into products (tenant_id, name, use_kind) values (${id}, 'Lixa descartável', 'internal') returning id`;
  await sql`insert into service_products (tenant_id, service_id, product_id, qty) values (${id}, ${svc}, ${lixa}, 2)`;
  // Amanhã às 14h, para editar e cancelar; e um que começou há pouco, para concluir
  for (const inicio of [`${addDays(todayStr(), 1)}T14:00-03:00`, COMECOU.toISOString()]) {
    await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
      values (${id}, ${cli}, ${svc}, ${inicio}::timestamptz, ${inicio}::timestamptz + interval '90 minutes', 8000, 'confirmed')`;
  }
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

/** Abre a ficha do horário de amanhã no Calendário. */
async function abrir(page: Page) {
  await page.goto(`/calendario?d=${addDays(todayStr(), 1)}`);
  await page.getByRole("button", { name: /Maria Souza, .*14:00/ }).click();
  const acoes = page.getByRole("group", { name: "Ações do atendimento" });
  await expect(acoes).toBeVisible();
  return acoes;
}

test("Cancelar pergunta em uma folhinha que fecha sozinha e só cancela no botão", async ({ page, context }, info) => {
  await semWebGL2(context);
  await estudio(context);
  const acoes = await abrir(page);
  await expect(acoes.getByRole("button")).toHaveText(["WhatsApp", "Editar", "Remarcar", "Faltou", "Cancelar"]);
  await expect(acoes.getByRole("button", { name: "Faltou" })).toBeDisabled();

  await acoes.getByRole("button", { name: "Cancelar" }).click();
  const pergunta = page.getByRole("alertdialog", { name: "Cancelar o horário de Maria Souza às 14:00?" });
  await expect(pergunta.getByRole("button", { name: "Voltar" })).toBeFocused();
  // Inteira na tela
  await expect(pergunta).toBeInViewport({ ratio: 1 });
  // Sem cobrir o botão de onde nasceu
  const semCobrir = () => expect(async () => {
    const folhinha = (await page.locator(".folhinha").boundingBox())!;
    const botao = (await acoes.getByRole("button", { name: "Cancelar" }).boundingBox())!;
    expect(Math.max(botao.y - (folhinha.y + folhinha.height), folhinha.y - (botao.y + botao.height))).toBeGreaterThanOrEqual(0);
  }).toPass({ timeout: 5000 });
  await semCobrir();
  // No celular, em tela baixa e com o botão no meio dela, não cabe inteira de nenhum lado: encolhe, sem cobrir e
  // com tudo ao alcance. A tela é forçada porque a altura da ficha muda com o texto da data
  if (info.project.name === "iphone-15") {
    await page.setViewportSize({ width: 393, height: 500 });
    await acoes.getByRole("button", { name: "Cancelar" }).evaluate((el) => {
      let rola = el.parentElement!;
      while (rola.scrollHeight <= rola.clientHeight || !/auto|scroll/.test(getComputedStyle(rola).overflowY)) rola = rola.parentElement!;
      rola.scrollTop += el.getBoundingClientRect().top - 230;
    });
    await expect(page.locator(".folhinha[data-justa]")).toBeVisible();
    await semCobrir();
    // Nessa altura ela pode rolar por dentro (último caso da Folhinha): o "Voltar" precisa ser alcançável, não estar à vista
    const voltar = pergunta.getByRole("button", { name: "Voltar" });
    await voltar.scrollIntoViewIfNeeded();
    await expect(voltar).toBeInViewport({ ratio: 0.9 });
  }
  await expect.poll(async () => (await new AxeBuilder({ page }).include(".folhinha").analyze()).violations.map((v) => v.id)).toEqual([]);
  // Esc fecha só a pergunta: a ficha continua aberta
  await page.keyboard.press("Escape");
  await expect(pergunta).toHaveCount(0);
  await expect(acoes.getByRole("button", { name: "Cancelar" })).toBeFocused();

  await acoes.getByRole("button", { name: "Cancelar" }).click();
  // No vidro é de segurar; dois toques também confirmam
  await pergunta.getByRole("button", { name: /Segure para cancelar horário/ }).click();
  await pergunta.getByRole("button", { name: /Toque de novo para cancelar/ }).click();
  await expect(page.getByText(/cancelado/i).first()).toBeVisible();
});

test("remarcar acha o serviço pela busca e a duração anda de 15 em 15", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  const acoes = await abrir(page);
  await acoes.getByRole("button", { name: "Remarcar" }).click();
  const folha = page.getByRole("dialog", { name: "Editar Maria" });
  const campo = folha.getByRole("button", { name: /^Serviço Pé e mão/ });
  await campo.click();
  // A lista abre inteira na tela
  await expect(folha.locator(".select-painel")).toBeInViewport({ ratio: 1 });
  const busca = folha.getByRole("combobox", { name: "Buscar serviço" });
  await busca.fill("gel");
  await expect(folha.getByRole("listbox", { name: "Serviço" }).getByRole("option")).toHaveText([/Unha em gel/]);
  await expect.poll(async () => (await new AxeBuilder({ page }).include(".select-painel").analyze()).violations.map((v) => v.id)).toEqual([]);
  await busca.press("Enter");
  await expect(folha.getByRole("listbox", { name: "Serviço" })).toHaveCount(0);
  await expect(folha.getByRole("button", { name: /^Serviço Unha em gel/ })).toBeFocused();
  await folha.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("region", { name: "Avisos" }).getByText("Agendamento atualizado")).toBeVisible();

  await page.getByRole("group", { name: "Ações do atendimento" }).getByRole("button", { name: "Editar" }).click();
  const duracao = page.getByRole("group", { name: "Duração" });
  await expect(duracao.getByRole("status")).toHaveText("1h");
  await duracao.getByRole("button", { name: "Aumentar 15 minutos" }).click();
  await expect(duracao.getByRole("status")).toHaveText("1h15");
  await semRolagemLateral(page);
});

test("produtos usados ao concluir: a quantidade muda na peça", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  await page.goto(`/calendario?d=${diaSP(COMECOU)}`);
  await page.getByRole("button", { name: /Maria Souza, / }).click();
  await page.getByRole("button", { name: "Concluir com produtos usados" }).click();
  const folha = page.getByRole("dialog", { name: "Concluir atendimento" });
  await expect(folha.getByRole("status").filter({ hasText: /^2$/ })).toHaveCount(1);
  await folha.getByRole("button", { name: "Mais um" }).click();
  await expect(folha.getByRole("status").filter({ hasText: /^3$/ })).toHaveCount(1);
});

test("Calendário: Hoje fica entre as setas e volta ao mês de hoje", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  await page.goto("/calendario?v=mes");
  const hoje = page.getByRole("button", { name: "Hoje", exact: true });
  await expect(hoje).toBeVisible();
  await expect(page.locator(".cal-fab")).toHaveCount(0);
  // Já no mês de hoje: tocar não muda de tela
  await hoje.click();
  await expect(page).toHaveURL(/calendario/);
  await page.getByRole("main").getByRole("button", { name: "Próximo mês" }).first().click();
  await expect(page).toHaveURL(new RegExp(`m=${addDays(`${todayStr().slice(0, 7)}-28`, 5).slice(0, 7)}`));
  await hoje.click();
  await expect(page).not.toHaveURL(new RegExp(`m=${addDays(`${todayStr().slice(0, 7)}-28`, 5).slice(0, 7)}`));
  await semRolagemLateral(page);
});

test("com o motor ligado, as ações viram vidro e respondem ao toque", async ({ page, context }) => {
  await motorSemDesenho(context);
  test.setTimeout(120_000); // WebGL em software no CI: cada toque espera a página
  await estudio(context);
  const acoes = await abrir(page);
  await expect(page.locator(".grupo-vidro[data-glass-ready]")).toBeVisible({ timeout: 30_000 });
  await acoes.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("button", { name: /Segure para cancelar horário/ })).toBeVisible();
});
