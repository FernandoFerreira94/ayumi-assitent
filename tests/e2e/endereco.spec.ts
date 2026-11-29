import { expect, test } from "./fixtures";

test("Endereço do estúdio: não aparece em Ajustes, cadastra no Meu perfil pelo sheet", async ({ page }) => {
  await page.goto("/ajustes");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("#ajuste-endereco")).toHaveCount(0);
  await page.goto("/perfil#endereco");
  await expect(page.getByRole("heading", { level: 1, name: "Meu perfil" })).toBeVisible();

  await page.getByRole("button", { name: "Cadastrar endereço" }).click();
  const sheet = page.getByRole("dialog", { name: "Endereço do estúdio" });
  // CEP primeiro: a busca (ViaCEP) pode ou não responder no teste; depois os campos são preenchidos à mão
  await sheet.getByLabel("CEP").fill("12245000");
  await expect(sheet.getByLabel("CEP")).toHaveValue("12245-000");
  await expect(sheet.getByText("Buscando o CEP…")).toHaveCount(0, { timeout: 10_000 });
  await sheet.getByLabel("Rua").fill("Rua das Flores");
  await sheet.getByLabel("Número").fill("430");
  await sheet.getByLabel("Complemento").fill("Sala 2");
  await sheet.getByLabel("Bairro").fill("Centro");
  await sheet.getByLabel("Cidade").fill("São José dos Campos");
  await sheet.getByLabel("UF").selectOption("SP");
  await sheet.getByRole("button", { name: "Salvar endereço" }).click();

  const line = "Rua das Flores, 430, Sala 2 - Centro, São José dos Campos - SP, 12245-000";
  await expect(page.getByText(line)).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver no mapa" })).toHaveAttribute("href", /google\.com\/maps/);
});

test("Endereço: campo obrigatório vazio mostra o erro e não fecha o sheet", async ({ page }) => {
  // link antigo de Ajustes redireciona para o Meu perfil
  await page.goto("/ajustes/endereco");
  await expect(page).toHaveURL(/\/perfil/);
  await page.getByRole("button", { name: "Cadastrar endereço" }).click();
  const sheet = page.getByRole("dialog", { name: "Endereço do estúdio" });
  await sheet.getByRole("button", { name: "Salvar endereço" }).click();
  await expect(sheet.getByRole("alert")).toHaveText("Digite o CEP com 8 números.");
});

test("Mensagens: salvar volta para a lista de Ajustes", async ({ page }) => {
  await page.goto("/ajustes/mensagens");
  await expect(page.getByRole("textbox", { name: "Texto ao agendar" })).toHaveValue(
    /^Oi! Seu horário de \{servico\} está agendado/,
  );
  await page.getByRole("button", { name: "Salvar mensagens" }).click();
  await expect(page).toHaveURL(/\/ajustes$/);
});

test.describe("prévia das mensagens com endereço", () => {
  // O link do mapa é uma URL longa sem espaço; no celular ela estourava a largura da tela
  test.use({
    studioAddress: "Rua das Flores, 123, Sala 4, Jardim Primavera, São José dos Campos - SP, 12200-000",
    viewport: { width: 375, height: 812 },
  });

  test("a prévia com o link do mapa não estoura a largura no celular", async ({ page }) => {
    await page.goto("/ajustes/mensagens");
    await expect(page.getByRole("heading", { name: "Mensagens no WhatsApp" })).toBeVisible();
    await expect(page.getByText(/google\.com\/maps/)).toBeVisible();
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth, `estouro horizontal: ${scrollWidth}px > ${clientWidth}px`).toBeLessThanOrEqual(clientWidth);
  });
});
