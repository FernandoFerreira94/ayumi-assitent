import { expect, test } from "./fixtures";

// Central de mensagens (Ajustes > Mensagens): grupos, liga/desliga com confirmação e editor em folha
test("lista em 3 grupos, desativar pede confirmação e o estado fica salvo", async ({ page }) => {
  await page.goto("/ajustes/mensagens");
  await expect(page.getByText("7 de 7 mensagens ativas")).toBeVisible();
  for (const g of ["Ao agendar", "Lembretes", "Mudanças no horário"])
    await expect(page.getByRole("region", { name: g })).toBeVisible();
  await expect(page.getByRole("region", { name: "Lembretes" }).getByRole("button", { name: /^Editar / })).toHaveCount(
    3,
  );
  await expect(page.getByText("Sempre enviadas: aviso para parar (SAIR) e código Pix.")).toBeVisible();

  const mudancas = page.getByRole("region", { name: "Mudanças no horário" });
  await mudancas.getByRole("switch", { name: "Remarcação ativa" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Desativar Remarcação?" })).toBeVisible();
  await expect(dialog.getByText(/não fica sabendo pelo WhatsApp/)).toBeVisible();
  await dialog.getByRole("button", { name: "Desativar" }).click();
  await expect(page.getByText("6 de 7 mensagens ativas")).toBeVisible();
  await expect(mudancas.getByText("O cliente não recebe")).toBeVisible();

  await page.reload();
  await expect(page.getByText("6 de 7 mensagens ativas")).toBeVisible();
  await expect(page.getByRole("switch", { name: "Remarcação ativa" })).toHaveAttribute("aria-checked", "false");
  // Ligar de novo não pede confirmação
  await page.getByRole("switch", { name: "Remarcação ativa" }).click();
  await expect(page.getByText("7 de 7 mensagens ativas")).toBeVisible();
});

test("1º aviso: texto único; pergunta e convite só para quem não confirmou", async ({ page }) => {
  await page.goto("/ajustes/mensagens");
  await page.getByRole("button", { name: "Editar 1º aviso" }).click();
  const sheet = page.getByRole("dialog");
  const texto = sheet.getByRole("textbox", { name: "Mensagem" });
  await expect(texto).toHaveValue("Oi! Passando para lembrar do seu horário de {servico} {dia} às {hora} 😊");
  await texto.fill("Oi, {nome}! Amanhã tem {servico} às {hora} 💅");
  await sheet.getByRole("button", { name: "Ver como chega" }).click();
  await expect(sheet.getByText(/Oi, Maria! Amanhã tem Alongamento às 14:30 💅 Pode me confirmar\?/)).toBeVisible();
  await expect(sheet.getByText(/Se precisar remarcar ou cancelar, é só me dizer por aqui/).first()).toBeVisible();
  await sheet.getByRole("radio", { name: "Já confirmou" }).click();
  // Texto da dona: quem já confirmou recebe só o texto dela, sem a despedida do app
  await expect(sheet.getByText("Oi, Maria! Amanhã tem Alongamento às 14:30 💅", { exact: true })).toBeVisible();
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Editar 1º aviso" }).click();
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Mensagem" })).toHaveValue(
    "Oi, {nome}! Amanhã tem {servico} às {hora} 💅",
  );
});

test("cada grupo de mensagens tem o seu ícone", async ({ page }) => {
  await page.goto("/ajustes/mensagens");
  for (const nome of ["Ao agendar", "Lembretes", "Mudanças no horário"])
    await expect(page.getByRole("region", { name: nome }).locator(".icon-tile").first()).toBeVisible();
});

test("tocar em um dado insere no cursor, mantém o foco e Salvar fecha no primeiro toque", async ({ page }) => {
  await page.goto("/ajustes/mensagens");
  await page.getByRole("button", { name: "Editar 1º aviso" }).click();
  const sheet = page.getByRole("dialog");
  const texto = sheet.getByRole("textbox", { name: "Mensagem" });
  // Os atalhos já estão embaixo do texto, sem precisar tocar nele antes
  await expect(sheet.getByRole("toolbar", { name: "Inserir dado" })).toBeVisible();
  await texto.fill("Oi !");
  await texto.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(3, 3));
  await sheet.getByRole("button", { name: "Inserir nome do cliente" }).click();
  await expect(texto).toHaveValue("Oi {nome}!");
  await expect(texto).toBeFocused();
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("Respostas do cliente: linha e folha próprias, Confirmado, Reagendar e Cancelar", async ({ page }) => {
  await page.goto("/ajustes/mensagens");
  await page.getByRole("button", { name: "Editar Respostas do cliente" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("button", { name: /^Editar (Confirmado|Reagendar|Cancelar)$/ })).toHaveCount(3);
  await expect(sheet.getByText(/Prontinho! Seu horário de amanhã às 14:30 está confirmado/)).toBeVisible();
  await sheet.getByRole("button", { name: "Editar Cancelar" }).click();
  await sheet
    .getByRole("textbox", { name: "Resposta Cancelar" })
    .fill("Tudo bem! Já te chamo para ver o horário de {dia}.");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(sheet.getByRole("button", { name: "Editar Cancelar" })).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Editar Respostas do cliente" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Editar Cancelar" }).click();
  await expect(page.getByRole("dialog").getByRole("textbox", { name: "Resposta Cancelar" })).toHaveValue(
    "Tudo bem! Já te chamo para ver o horário de {dia}.",
  );
});
