import { expect, test } from "./fixtures";
import { preencheAgendar } from "./agendar";
import { addDays, todayStr } from "../../src/lib/dates";

test("cria serviço, cliente e agendamento; avisa conflito; cancela com desfazer", async ({ page }) => {
  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Alongamento");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("150,00");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
  await expect(page.getByText("Alongamento · 1h · R$ 150,00")).toBeVisible();

  await page.goto("/clientes");
  await page.getByRole("button", { name: "Nova cliente" }).click();
  await page.getByLabel("Nome").fill("Maria Silva");
  await page.getByLabel("WhatsApp").fill("11987654321");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrada")).toBeVisible();

  // Amanhã: horário de hoje que já terminou seria concluído sozinho ao abrir a agenda
  await page.goto(`/calendario?d=${addDays(todayStr(), 1)}`);
  const agendar = async (hora: string) => {
    await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
    // Seletores em lista por letra, como os contatos do iPhone
    await expect(page.getByRole("region", { name: "M" })).toBeVisible();
    await preencheAgendar(page, { cliente: /Maria Silva/, servicos: [/Alongamento/], hora });
    await page.getByRole("button", { name: "Agendar", exact: true }).last().click();
  };

  await agendar("09:00");
  // Conta de teste sem WhatsApp conectado: salva, mas avisa que o lembrete não sai
  await expect(page.getByRole("heading", { name: "Agendado, sem lembrete" })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByText("R$ 150,00").first()).toBeVisible();
  const bloco = page.getByRole("button", { name: /Maria Silva/ });
  await expect(bloco).toBeVisible();

  await agendar("09:30");
  await expect(page.getByRole("heading", { name: "Não deu para agendar" })).toBeVisible();
  await page.getByRole("button", { name: "Escolher outro horário" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Esse horário acabou de ser ocupado" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Na linha do dia, tocar no bloco abre as ações
  await bloco.click();
  // Cancelar pergunta se avisa a cliente (nada marcado; foco no Voltar) e tem o Desfazer
  await page.getByRole("button", { name: "Mais ações" }).click();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("alertdialog", { name: /Cancelar o horário de Maria Silva/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Voltar" })).toBeFocused();
  await page.getByRole("button", { name: "Cancelar sem avisar" }).click();
  await expect(page.getByText("Agendamento cancelado")).toBeVisible();
  await expect(bloco).toHaveCount(0);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(bloco).toBeVisible();
});
