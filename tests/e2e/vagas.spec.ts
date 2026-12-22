import type { BrowserContext } from "@playwright/test";
import postgres from "postgres";
import { expect, test } from "./fixtures";

/** Salão do teste com um serviço e duas profissionais (Ana, a da dona, e Bia), expediente padrão. */
async function team(context: BrowserContext) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const cookie = (await context.cookies()).find((c) => c.name === "better-auth.session_token")!;
  const token = decodeURIComponent(cookie.value).split(".")[0]!;
  const [m] = await sql`select m.user_id, m.tenant_id from session s join memberships m on m.user_id = s."userId" where s.token = ${token}`;
  const T = m!.tenant_id as string;
  await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${T}, 'Corte', 60, 8000)`;
  const [{ id: ana }] = await sql`select default_professional_id(${T}::uuid) as id`;
  await sql`update professionals set display_name = 'Ana' where id = ${ana}`;
  const [{ id: bia }] = await sql`insert into professionals (tenant_id, display_name, position) values (${T}, 'Bia', 9) returning id`;
  return { sql, userId: m!.user_id as string, bia: bia as string };
}

test("duas profissionais: Geral pergunta quem atende; o filtro mostra só a escolhida", async ({ page, context }) => {
  const { sql } = await team(context);
  await sql.end();
  await page.goto("/vagas");
  await page.getByRole("navigation", { name: "Dia" }).getByRole("link").nth(1).click();
  const filter = page.getByRole("group", { name: "Agenda de qual profissional" });
  await expect(filter.getByRole("button", { name: "Geral" })).toHaveAttribute("aria-pressed", "true");

  // o dia seguinte pode ser domingo (folga no expediente padrão): vai ao primeiro dia com vaga
  const days = page.getByRole("navigation", { name: "Dia" }).getByRole("link", { name: /vagas$/ });
  await days.nth(1).click();
  await page.getByRole("button", { name: /às 14:00, livres: Ana e Bia$/ }).click();
  const who = page.getByRole("dialog", { name: "Quem atende?" });
  await expect(who.getByRole("radio", { name: /Ana/ })).toBeChecked();
  await who.getByRole("radio", { name: /Bia/ }).click();
  await who.getByRole("button", { name: "Continuar agendamento" }).click();
  await expect(page.getByRole("dialog", { name: /agendamento/i })).toBeVisible();

  await page.goto("/vagas");
  // hoje depois das 14h não tem mais esse horário: volta ao mesmo dia futuro
  await days.nth(1).click();
  await page.waitForURL(/\/vagas\?/);
  await filter.getByRole("button", { name: "Bia" }).click();
  await expect(page.getByText(/^Bia · /)).toBeVisible();
  // hoje pode já ter passado das 14:00 (o CI roda a qualquer hora): olha o primeiro dia com vaga a partir de amanhã
  await page.getByRole("navigation", { name: "Dia" }).getByRole("link").nth(1).click();
  await days.nth(1).click();
  await expect(page.getByRole("button", { name: /livres:/ })).toHaveCount(0);
  // Hoje o 14:00 pode já ter passado (a CI roda à tarde): confere num dia à frente
  await days.nth(1).click();
  await expect(page.getByRole("button", { name: /às 14:00$/ }).first()).toBeVisible();
});

test("profissional logada vê as próprias vagas, sem filtro nem + Serviço", async ({ page, context }) => {
  const { sql, userId, bia } = await team(context);
  await sql`update memberships set role = 'professional', professional_id = ${bia} where user_id = ${userId}`;
  // Já passou do primeiro acesso; sem isto o app leva a /boas-vindas
  await sql`update professionals set setup_done_at = now() where id = ${bia}`;
  await sql.end();
  await page.goto("/vagas");
  await expect(page).toHaveURL(/\/vagas/);
  await expect(page.getByRole("link", { name: "Corte" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Agenda de qual profissional" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^(\+ Serviço|Novo serviço)$/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /livres:/ })).toHaveCount(0);
});

test("expediente salvo e vagas listadas com texto para copiar", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/vagas");
  await expect(page.getByText("Nenhum serviço cadastrado")).toBeVisible();

  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Gel");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("100");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();

  // abre todos os dias das 06:00 às 22:00 para não depender do dia da semana de hoje
  await page.goto("/ajustes/expediente");
  for (let i = 0; i < 7; i++) {
    await page.locator(`input[name="open-${i}"]`).check();
    await page.locator(`select[name="opens-${i}"]`).selectOption("06:00");
    await page.locator(`select[name="closes-${i}"]`).selectOption("22:00");
  }
  // Pausa de almoço: some das vagas
  await page.getByLabel("Pausa", { exact: true }).check();
  await page.getByLabel("Pausa: começa").selectOption("12:00");
  await page.getByLabel("Pausa: termina").selectOption("13:00");
  await page.getByRole("button", { name: "Salvar expediente" }).click();
  await expect(page.getByText("Expediente salvo")).toBeVisible();
  // Depois de salvar o formulário mantém o que foi escolhido (antes o <select> voltava ao horário antigo)
  await expect(page.locator(`select[name="closes-0"]`)).toHaveValue("22:00");
  await page.reload();
  await expect(page.locator(`select[name="opens-0"]`)).toHaveValue("06:00");

  await page.goto("/vagas");
  await expect(page.getByRole("link", { name: "Gel" })).toHaveAttribute("aria-current", "true");
  // amanhã: o dia inteiro está à frente, qualquer que seja a hora do teste
  await page.getByRole("navigation", { name: "Dia" }).getByRole("link").nth(1).click();
  await expect(page).toHaveURL(/[?&]d=/);
  // uma profissional só: sem filtro
  await expect(page.getByRole("group", { name: "Agenda de qual profissional" })).toHaveCount(0);
  await expect(page.getByRole("list").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /às 14:00$/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /às 12:00$/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Copiar texto para divulgar" }).click();
  await page.getByRole("button", { name: "Copiar texto", exact: true }).click();
  await expect(page.getByText("Texto copiado")).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toContain("Horários disponíveis para Gel");
  expect(copied).toMatch(/\*\w{3}, \d{2}\/\d{2}\*/);
});

test("+ Serviço em Vagas abre a folha por cima, sem sair da tela", async ({ page }) => {
  await page.goto("/vagas");
  // Sem serviço: o vazio já oferece criar na folha
  const trigger = page.getByRole("button", { name: /^(\+ Serviço|Novo serviço)$/ });
  await expect(async () => {
    await trigger.first().click({ timeout: 1000 });
    await expect(page.getByRole("dialog", { name: "Novo serviço" })).toBeVisible({ timeout: 1000 });
  }).toPass();
  const sheet = page.getByRole("dialog", { name: "Novo serviço" });
  await sheet.getByRole("textbox", { name: "Nome", exact: true }).fill("Spa dos pés");
  await sheet.getByRole("textbox", { name: /Preço/ }).fill("60,00");
  await sheet.getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/\/vagas/);
  await expect(page.getByRole("link", { name: "Spa dos pés" })).toBeVisible();
});
