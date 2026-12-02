import { expect, test } from "./fixtures";

// Central de mensagens (Ajustes > Mensagens): grupos, liga/desliga com confirmação e editor em folha
test("lista em 4 grupos, desativar pede confirmação e o estado fica salvo", async ({ page }) => {
  await page.goto("/ajustes/mensagens");
  await expect(page.getByText("6 de 6 mensagens ativas")).toBeVisible();
  for (const g of ["Ao agendar", "Lembretes", "Mudanças no horário", "Respostas da cliente"])
    await expect(page.getByRole("region", { name: g })).toBeVisible();
  await expect(page.getByText("Sempre enviadas: aviso para parar (SAIR) e código Pix.")).toBeVisible();

  const mudancas = page.getByRole("region", { name: "Mudanças no horário" });
  await mudancas.getByRole("switch", { name: "Remarcação ativa" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Desativar Remarcação?" })).toBeVisible();
  await expect(dialog.getByText(/não fica sabendo pelo WhatsApp/)).toBeVisible();
  await dialog.getByRole("button", { name: "Desativar" }).click();
  await expect(page.getByText("5 de 6 mensagens ativas")).toBeVisible();
  await expect(mudancas.getByText("1 de 2 ativas")).toBeVisible();
  await expect(mudancas.getByText("Desativada")).toBeVisible();

  await page.reload();
  await expect(page.getByText("5 de 6 mensagens ativas")).toBeVisible();
  await expect(page.getByRole("switch", { name: "Remarcação ativa" })).toHaveAttribute("aria-checked", "false");
  // Ligar de novo não pede confirmação
  await page.getByRole("switch", { name: "Remarcação ativa" }).click();
  await expect(page.getByText("6 de 6 mensagens ativas")).toBeVisible();
});

test("1º aviso: texto único; pergunta só para quem não confirmou (sem menu numerado)", async ({ page }) => {
  await page.goto("/ajustes/mensagens");
  await page.getByRole("button", { name: "Editar 1º aviso" }).click();
  const sheet = page.getByRole("dialog");
  const texto = sheet.getByRole("textbox", { name: "Texto da mensagem" });
  await expect(texto).toHaveValue("Oi! Passando para lembrar do seu horário de {servico} {dia} às {hora} 😊");
  await texto.fill("Oi, {nome}! Amanhã tem {servico} às {hora} 💅");
  await expect(sheet.getByText(/Oi, Maria! Amanhã tem Alongamento às 14:30 💅 Pode me confirmar\?/)).toBeVisible();
  await expect(sheet.getByText(/1 - Confirmado/)).toHaveCount(0);
  await sheet.getByRole("radio", { name: "Já confirmou" }).click();
  // Texto da dona: quem já confirmou recebe só o texto dela, sem a despedida do app
  await expect(sheet.getByText("Oi, Maria! Amanhã tem Alongamento às 14:30 💅", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const lembretes = page.getByRole("region", { name: "Lembretes" });
  await expect(lembretes.getByText("Editada")).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Editar 1º aviso" }).click();
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Texto da mensagem" })).toHaveValue(
    "Oi, {nome}! Amanhã tem {servico} às {hora} 💅",
  );
});

test("Respostas da cliente em 3 abas: Confirmado, Reagendar e Cancelar", async ({ page }) => {
  await page.goto("/ajustes/mensagens");
  await page.getByRole("button", { name: "Editar Respostas" }).click();
  const sheet = page.getByRole("dialog");
  const abas = sheet.getByRole("radiogroup", { name: "Qual resposta" }).getByRole("radio");
  await expect(abas).toHaveText(["Confirmado", "Reagendar", "Cancelar"]);
  await expect(sheet.getByText(/Prontinho! Seu horário de amanhã às 14:30 está confirmado/)).toBeVisible();
  await sheet.getByRole("radio", { name: "Cancelar" }).click();
  const texto = sheet.getByRole("textbox", { name: "Texto da resposta Cancelar" });
  await texto.fill("Tudo bem! Já te chamo para ver o horário de {dia}.");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Respostas da cliente" }).getByText("Editada")).toBeVisible();
});
