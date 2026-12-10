import { expect, test } from "./fixtures";

/**
 * Produtos (Parte 1): sugestões do segmento do estabelecimento de teste (nail_designer), cadastro, entrada de
 * mercadoria com despesa no Financeiro, contagem e estoque mínimo.
 */
test("produtos: sugestões, cadastro, chegou mercadoria, contei e estoque baixo", async ({ page }) => {
  await page.goto("/agenda");
  // Antes da hidratação o avatar não abre o menu: repete até abrir
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(async () => {
    await page.getByRole("button", { name: "Abrir menu" }).click({ timeout: 1000 });
    await expect(menu).toBeVisible({ timeout: 1000 });
  }).toPass();
  await menu.getByRole("link", { name: "Produtos" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Produtos" })).toBeVisible();
  await expect(page.getByText("Nenhum produto ainda")).toBeVisible();

  // Sugestões do segmento: produto de revenda sem preço não passa
  await page.getByRole("button", { name: "Começar com sugestões" }).click();
  const sugestoes = page.getByRole("dialog", { name: "Começar com sugestões" });
  await sugestoes.getByRole("checkbox", { name: "Esmalte" }).check();
  await sugestoes.getByRole("checkbox", { name: "Top coat" }).check();
  await sugestoes.getByLabel("Preço de Esmalte (R$)").fill("2500");
  await sugestoes.getByRole("button", { name: "Cadastrar 2 produtos" }).click();
  await expect(sugestoes.getByText("Ponha o preço de venda de Top coat.")).toBeVisible();
  await sugestoes.getByRole("checkbox", { name: "Top coat" }).uncheck();
  await sugestoes.getByRole("button", { name: "Cadastrar 1 produto" }).click();
  await expect(page.getByText("1 produto cadastrado", { exact: true })).toBeVisible();
  const esmalte = page.getByRole("button", { name: /^Esmalte/ });
  await expect(esmalte).toContainText(/R\$\s25,00/);

  // Excluir pede para digitar a palavra; sem movimento, some de vez
  await esmalte.click();
  await page.getByRole("button", { name: "Excluir produto" }).click();
  await page.getByLabel("Digite excluir para confirmar").fill("excluir");
  await page.getByRole("button", { name: "Excluir", exact: true }).click();
  await expect(page.getByText("Esmalte excluído", { exact: true })).toBeVisible();
  await expect(page.getByText("Nenhum produto ainda")).toBeVisible();

  // Cadastro avulso
  await page.getByRole("button", { name: "Cadastrar produto" }).click();
  const ficha = page.getByRole("dialog", { name: "Novo produto" });
  await ficha.getByLabel("Nome", { exact: true }).fill("Pomada");
  await ficha.getByLabel("Preço de venda (R$)").fill("4500");
  await ficha.getByRole("button", { name: "Cadastrar", exact: true }).click();
  await expect(page.getByText("Produto cadastrado", { exact: true })).toBeVisible();
  const pomada = page.getByRole("button", { name: /^Pomada/ });
  await expect(pomada).toContainText(/R\$\s45,00/);
  await expect(pomada).toContainText("0 un.");

  // Chegou mercadoria: 5 a R$ 18,00, com a despesa ligada (padrão)
  await pomada.click();
  await page.getByRole("button", { name: "Chegou mercadoria" }).click();
  const entrada = page.getByRole("dialog", { name: "Chegou mercadoria" });
  await entrada.getByLabel("Quantidade").fill("5");
  await entrada.getByLabel("Custo de cada (R$)").fill("1800");
  await expect(entrada.getByRole("switch", { name: "Lançar como despesa" })).toHaveAttribute("aria-checked", "true");
  await expect(entrada.getByText(/Financeiro > Produtos · R\$\s90,00/)).toBeVisible();
  await entrada.getByRole("button", { name: "Somar 5 ao estoque" }).click();
  await expect(page.getByText("Estoque atualizado", { exact: true })).toBeVisible();
  await expect(pomada).toContainText("5 un.");
  await expect(pomada).toContainText(/custo R\$\s18,00/);

  // A compra entrou como despesa do mês em Financeiro > Produtos
  await page.goto("/financeiro");
  await page.getByRole("button", { name: /Produtos\s*1 despesa/ }).click();
  await expect(page.getByRole("button", { name: /Editar Compra: Pomada, R\$\s90,00/ })).toBeVisible();

  // Tirar do estoque só tira: sem "Compra" entre os motivos
  await page.goto("/produtos");
  await pomada.click();
  await page.getByRole("button", { name: "Tirar do estoque" }).click();
  const saida = page.getByRole("dialog", { name: "Uso no salão" });
  await expect(saida.getByRole("radio", { name: "Compra" })).toHaveCount(0);
  await expect(saida.getByRole("radio", { name: "Perda ou vencido" })).toBeVisible();
  await saida.getByRole("button", { name: "Tirar 1 do estoque" }).click();
  await expect(page.getByText("Estoque atualizado", { exact: true }).first()).toBeVisible();
  await expect(pomada).toContainText("4 un.");

  // Card do mês: entrou R$ 90 (5 × 18), usado no salão R$ 18, lucro na revenda 60%; folha com a compra
  const mes = page.getByRole("region", { name: "Mercadoria do mês" });
  await expect(mes).toContainText(/R\$\s90,00/);
  await expect(mes).toContainText("5 un. em 1 compra");
  await expect(mes.getByRole("group", { name: "Usado no salão" })).toContainText(/R\$\s18,00/);
  await expect(mes.getByRole("group", { name: "Lucro na revenda" })).toContainText("60%");
  await mes.getByRole("button", { name: "Ver compras" }).click();
  const compras = page.getByRole("dialog", { name: /Compras de/ });
  await expect(compras).toContainText(/vende por R\$\s225,00/);
  await page.keyboard.press("Escape");

  // Aba Estoque: Contei 3
  await page.goto("/produtos?aba=estoque");
  await page.getByRole("button", { name: "Contei Pomada" }).click();
  const contagem = page.getByRole("dialog", { name: "Contei" });
  await contagem.getByLabel("Quantas tem").fill("3");
  await contagem.getByRole("button", { name: "Ajustar para 3" }).click();
  await expect(page.getByText("Estoque atualizado", { exact: true }).first()).toBeVisible();
  await page.getByRole("tab", { name: "Produtos" }).click();
  await expect(pomada).toContainText("3 un.");
  const baixo = page.getByRole("group", { name: "Estoque baixo" });
  await expect(baixo).toContainText("0");

  // Mínimo 3: o selo fica âmbar e o número de estoque baixo vira 1
  await pomada.click();
  const editar = page.getByRole("dialog", { name: "Pomada" });
  await editar.getByLabel("Estoque mínimo").fill("3");
  await editar.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText("Produto salvo", { exact: true })).toBeVisible();
  await expect(pomada.locator("[data-estado]")).toHaveAttribute("data-estado", "low");
  await expect(baixo).toContainText("1");

  // Celular de 390 px: lista (a tabela é só do desktop), 3 números e nada estoura a largura
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole("table")).toBeHidden();
  await expect(page.getByRole("group", { name: "Valor em estoque (custo)" })).toBeHidden();
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, `estouro horizontal: ${scrollWidth}px > ${clientWidth}px`).toBeLessThanOrEqual(clientWidth);
  if (process.env.PRINTS) await page.screenshot({ path: `${process.env.PRINTS}/produtos-390.png`, scale: "css" });
});
