import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { preencheAgendar } from "./agendar";
import { todayStr } from "../../src/lib/dates";

/** Mês que vem (YYYY-MM): os dias 5 a 14 dele estão sempre no futuro. */
const [y, m] = todayStr().split("-").map(Number);
const nextMonth = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
const on = (day: number) => `${nextMonth}-${String(day).padStart(2, "0")}`;

/** Folha Bloquear > Vários dias, do dia 5 ao 14 do mês que vem. */
async function pickTenDays(page: Page) {
  await page.goto(`/calendario?d=${todayStr()}`);
  await page.getByRole("button", { name: "Bloquear" }).click();
  const sheet = page.getByRole("dialog", { name: "Bloquear agenda" });
  await sheet.getByText("Vários dias", { exact: true }).click();
  await sheet.getByRole("button", { name: "Próximo mês" }).click();
  // A grade também mostra o "5" do mês seguinte, no fim: o primeiro é o do mês escolhido
  await sheet.getByRole("button", { name: /^5, / }).first().click();
  await sheet.getByRole("button", { name: /^14, / }).first().click();
  await sheet.getByLabel("Motivo (opcional)").fill("Viagem");
  await expect(sheet.getByText("10 dias bloqueados")).toBeVisible();
  await sheet.getByRole("button", { name: "Bloquear 10 dias" }).click();
  return sheet;
}

test("bloqueia um horário, mostra na agenda e remove com desfazer", async ({ page }) => {
  await page.goto(`/calendario?d=${todayStr()}`);
  await page.getByRole("button", { name: "Bloquear" }).click();
  await page.getByLabel("Início").selectOption("12:00");
  await page.getByLabel("Fim").selectOption("13:00");
  await page.getByLabel("Motivo (opcional)").fill("Almoço");
  await page.getByRole("button", { name: "Bloquear", exact: true }).last().click();
  await expect(page.getByText("Horário bloqueado")).toBeVisible();
  const bloco = page.getByRole("button", { name: /Bloqueado · Almoço/ });
  await expect(bloco).toContainText("12:00–13:00");

  // Na linha do dia, tocar no bloco abre a folha com Remover
  await bloco.click();
  await page.getByRole("button", { name: "Remover" }).click();
  await expect(page.getByText("Bloqueio removido")).toBeVisible();
  await expect(bloco).toHaveCount(0);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(page.getByText("12:00–13:00")).toBeVisible();
});

test("fim antes do início mostra erro claro", async ({ page }) => {
  await page.goto(`/calendario?d=${todayStr()}`);
  await page.getByRole("button", { name: "Bloquear" }).click();
  await page.getByLabel("Início").selectOption("14:00");
  await page.getByLabel("Fim").selectOption("13:00");
  await page.getByRole("button", { name: "Bloquear", exact: true }).last().click();
  await expect(page.getByRole("alert").filter({ hasText: "O fim precisa ser depois do início" })).toBeVisible();
});

test("bloqueia vários dias, mostra a faixa, remove o período e desfaz", async ({ page }) => {
  const sheet = await pickTenDays(page);
  // O resumo da folha diz o mesmo que o aviso: espera ela fechar
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText("10 dias bloqueados")).toBeVisible();

  await page.goto(`/calendario?d=${on(8)}`);
  const faixa = page.getByRole("button", { name: /Viagem · dia todo/ });
  await expect(faixa).toBeVisible();
  await faixa.click();
  await page.getByRole("button", { name: "Remover os 10 dias" }).click();
  await expect(page.getByText("Bloqueio removido")).toBeVisible();
  await expect(faixa).toHaveCount(0);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(faixa).toBeVisible();
});

test("com cliente marcado, avisa quem é; bloqueia e o atendimento continua", async ({ page }) => {
  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Escova");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("80,00");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome").fill("Ana Lima");
  await page.getByLabel("WhatsApp").fill("11987650000");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();

  await page.goto(`/calendario?d=${on(6)}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente: /Ana Lima/, servicos: [/Escova/], hora: "10:00" });
  await page.getByRole("button", { name: "Agendar", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();

  const sheet = await pickTenDays(page);
  await expect(sheet.getByText("1 cliente marcado nesses dias")).toBeVisible();
  await expect(sheet.getByText("Ana Lima")).toBeVisible();
  await sheet.getByRole("button", { name: "Bloquear e resolver depois" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByText("10 dias bloqueados")).toBeVisible();

  await page.goto(`/calendario?d=${on(6)}`);
  await expect(page.getByRole("button", { name: /Viagem · dia todo/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Ana Lima, Escova, 10:00/ })).toBeVisible();
});
