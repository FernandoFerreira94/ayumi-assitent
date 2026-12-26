import { expect, test } from "./fixtures";
import { preencheAgendar } from "./agendar";
import { confirmaConferencia } from "./conferencia";
import { addDays, todayStr } from "../../src/lib/dates";

test("Histórico do cartão mostra a remarcação acima da marcação, com quem fez", async ({ page }) => {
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

  await page.goto(`/calendario?d=${addDays(todayStr(), 2)}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente: /Ana Lima/, servicos: [/Escova/], hora: "09:00" });
  await page.getByRole("button", { name: "Agendar", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();

  await page.getByRole("button", { name: /Ana Lima, Escova, 09:00/ }).click();
  await page.getByRole("button", { name: "Remarcar" }).click();
  await page.getByLabel("Horário").selectOption("12:00");
  await page.getByRole("button", { name: "Salvar" }).click();
  await confirmaConferencia(page, "Remarcar");
  await expect(page.getByText("Agendamento atualizado")).toBeVisible();

  await page.goto(`/calendario?d=${addDays(todayStr(), 2)}`);
  await page.getByRole("button", { name: /Ana Lima, Escova, 12:00/ }).click();
  await page.getByRole("button", { name: "Histórico" }).click();
  const linhas = page.getByRole("dialog", { name: "Histórico do horário" }).getByRole("listitem");
  await expect(linhas).toHaveCount(2);
  await expect(linhas.nth(0)).toContainText(/Mudou de .*\s·\s9h para .*\s·\s12h/);
  await expect(linhas.nth(0)).toContainText("Por E2E");
  await expect(linhas.nth(1)).toContainText(/Marcado para .*\s·\s9h/);
  await expect(linhas.nth(1)).toContainText("Por E2E");
});
