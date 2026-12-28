// tests/e2e/largura.spec.ts
import { expect, test } from "./fixtures";

test("menu lateral no lugar da barra do rodapé", async ({ page }) => {
  await page.goto("/agenda");
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  await expect(nav).toBeVisible();
  await expect(page.locator(".tabbar")).toBeHidden();
  await expect(nav.getByRole("link", { name: "Painel" })).toHaveAttribute("aria-current", "page");

  await nav.getByRole("link", { name: "Vagas" }).click();
  await expect(page).toHaveURL(/\/vagas$/);
  await expect(nav.getByRole("link", { name: "Vagas" })).toHaveAttribute("aria-current", "page");
});

test("avatar do menu lateral abre o cartão do perfil; Sair pede confirmação", async ({ page }) => {
  await page.goto("/agenda");
  const nav = page.getByRole("navigation", { name: "Navegação principal" });
  await nav.getByRole("button", { name: /Perfil e conta/ }).click();
  const menu = page.getByRole("dialog", { name: "Perfil e conta" });
  await expect(menu).toBeVisible();
  // O cartão fica inteiro na tela, colado no menu lateral
  const box = (await menu.boundingBox())!;
  const vp = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(vp.height);
  await expect(menu.getByRole("link", { name: /Meu perfil/ })).toHaveAttribute("href", "/perfil");

  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();

  await nav.getByRole("button", { name: /Perfil e conta/ }).click();
  await menu.getByRole("button", { name: /Sair da conta/ }).click();
  const confirm = page.getByRole("dialog", { name: "Sair da conta?" });
  await expect(confirm).toBeVisible();
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  await expect(confirm).toBeHidden();
});

test("? abre a lista de atalhos do teclado", async ({ page }) => {
  await page.goto("/agenda");
  const dialog = page.getByRole("dialog", { name: "Atalhos do teclado" });
  await expect(async () => {
    await page.keyboard.press("?");
    await expect(dialog).toBeVisible({ timeout: 1000 });
  }).toPass();
  await dialog.getByRole("button", { name: "Fechar" }).click();
  await expect(dialog).toBeHidden();
});

test("a coluna não fica presa nos 520 px do celular", async ({ page }) => {
  await page.goto("/ajustes");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  // boundingBox não espera: sem isto, pegar o <main> no meio da troca do loading dá null
  const main = page.locator("main").first();
  await expect(main).toBeVisible();
  const box = await main.boundingBox();
  expect(box!.width).toBeGreaterThan(600);
});

test("N abre o novo agendamento como painel lateral, e Fechar fecha", async ({ page }) => {
  await page.goto("/agenda");
  const sheet = page.getByRole("dialog").last();
  // O atalho só existe depois da hidratação; repete a tecla até o ouvinte estar ligado
  await expect(async () => {
    await page.keyboard.press("n");
    await expect(sheet).toBeVisible({ timeout: 1000 });
  }).toPass();
  const vp = page.viewportSize()!;
  const box = (await sheet.boundingBox())!;
  expect(box.x + box.width).toBeGreaterThan(vp.width - 2);
  expect(box.height).toBeGreaterThan(vp.height - 2);
  await sheet.getByRole("button", { name: "Fechar" }).click();
  await expect(sheet).toBeHidden();
});

test("alvos do menu têm pelo menos 44 px", async ({ page }) => {
  await page.goto("/agenda");
  const links = page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link");
  for (const link of await links.all()) {
    const b = (await link.boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(44);
  }
});

test("Painel de tela larga: números, próxima cliente, mini mês, pendências e Dia/Semana", async ({ page }) => {
  await page.goto("/agenda");
  await expect(page.getByRole("region", { name: "Ganhos da semana" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Confirmações de hoje" })).toBeVisible();
  await expect(page.getByRole("region", { name: /Próximo cliente|Atendendo agora/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Pendências" })).toContainText("Tudo em dia");

  // Mini mês: o próximo mês troca o título e o clique num dia abre a agenda dele, sem recarregar
  const mes = page.getByRole("region", { name: "Mês" });
  const titulo = mes.getByRole("heading");
  const antes = await titulo.textContent();
  await mes.getByRole("button", { name: "Próximo mês" }).click();
  await expect(titulo).not.toHaveText(antes!);
  await mes.getByRole("button", { name: /^15\b/ }).click();
  await expect(page).toHaveURL(/\/agenda\?d=\d{4}-\d{2}-15$/);
  await expect(page.getByRole("region", { name: "Primeiro cliente do dia" })).toBeVisible();

  // Semana: troca a agenda pela visão da semana e lembra a escolha
  await page.getByRole("tab", { name: "Semana" }).click();
  await expect(page.getByRole("tab", { name: "Semana" })).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("link", { name: /^dom/ })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("tab", { name: "Semana" })).toHaveAttribute("aria-selected", "true");
});

test("Clientes no desktop: a ficha abre ao lado da lista e os filtros trocam a lista", async ({ page }) => {
  const vp = page.viewportSize()!;
  test.skip(vp.width < 1024, "ficha ao lado só a partir de 1024 px");
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome").fill("Bia Souza");
  await page.getByLabel("WhatsApp").fill("11987651111");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();

  await expect(page.getByRole("region", { name: "Resumo dos clientes" })).toBeVisible();
  await page
    .getByRole("button", { name: /Bia Souza/ })
    .first()
    .click();
  const ficha = page.getByRole("region", { name: "Ficha de Bia Souza" });
  await expect(ficha).toBeVisible();
  await expect(ficha.getByText("Nenhum marcado")).toBeVisible();
  // Não abriu folha por cima: a ficha está na própria tela
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("navigation", { name: "Filtrar clientes" }).getByRole("link", { name: "Novos" }).click();
  await expect(page).toHaveURL(/\?f=novas$/);
  await expect(page.getByRole("button", { name: /^Bia Souza/ })).toBeVisible();
  await page.getByRole("navigation", { name: "Filtrar clientes" }).getByRole("link", { name: "Sumidos" }).click();
  await expect(page.getByText('Nenhum cliente em "Sumidos"')).toBeVisible();
});

test("Financeiro de tela larga: 6 meses, quem mais trouxe e faltas", async ({ page }) => {
  await page.goto("/financeiro");
  await expect(page.getByRole("heading", { name: "Últimos 6 meses" })).toBeVisible();
  await expect(page.getByRole("img", { name: "Recebido e despesas dos últimos meses" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Quem mais trouxe no mês" })).toBeVisible();
  await expect(page.getByText("Nenhum atendimento concluído nesse mês.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Faltas no mês" })).toBeVisible();
});

test("Pendências sem fila fica na coluna curta; Vagas usa a largura toda", async ({ page }) => {
  const width = async () => (await page.locator("main").first().boundingBox())!.width;
  await page.goto("/pendencias");
  await expect(page.getByText("Tudo em dia")).toBeVisible();
  // Coluna de 720 px: com a moldura larga, os botões do topo ficavam além do fim do conteúdo
  expect(await width()).toBeLessThanOrEqual(720);

  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Gel");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("100");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
  await page.goto("/vagas");
  await expect(page.getByRole("link", { name: "Gel" })).toBeVisible();
  expect(await width()).toBeGreaterThan(900);
});

test("Serviços no desktop vira tabela com o mês", async ({ page }) => {
  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Gel");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("100");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
  await expect(page.getByText("receita do mês", { exact: true })).toBeVisible();
  await expect(page.getByText("Receita do mês", { exact: true })).toBeVisible();
  await expect(page.getByRole("main").getByRole("listitem").filter({ hasText: "Gel" })).toContainText(
    "Feitos no mês: 0",
  );
});

test("Ajustes no desktop: a lista sozinha; cada seção abre sozinha com seta de voltar", async ({ page }) => {
  await page.goto("/ajustes");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  await expect(page.getByRole("tab", { name: "Conexões" })).toBeVisible();
  // Conexões abrem em acordeão também no desktop
  await page.locator("#ajuste-whatsapp").click();
  await expect(page.locator("#ajuste-whatsapp")).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("tab", { name: "Atendimento" }).click();
  await page.getByRole("link", { name: /Mensagens para o cliente/ }).click();
  await expect(page).toHaveURL(/\/ajustes\/mensagens$/);
  // A lista não fica ao lado: só a seção aberta
  await expect(page.getByRole("link", { name: /Expediente/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Voltar" }).click();
  await expect(page).toHaveURL(/\/ajustes\?aba=atendimento$/);
});

test("Pacotes no menu lateral (Gestão): números lado a lado e as três abas", async ({ page }, info) => {
  await page.goto("/agenda");
  await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("link", { name: "Pacotes" }).click();
  await expect(page).toHaveURL(/\/planos$/);
  // Conta nova não tem serviço: Planos mostra só o aviso, e cadastrar por ele libera o resumo e as abas
  await expect(page.getByRole("region", { name: "Cadastre um serviço primeiro" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resumo dos planos" })).toBeHidden();
  await page.getByRole("button", { name: "Cadastrar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Esmaltação");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("45,00");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
  await expect(page.getByRole("region", { name: "Cadastre um cliente" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resumo dos planos" })).toContainText("clientes com pacote");
  await expect(page.getByText("Nenhum cliente com pacote em uso")).toBeVisible();
  await page.getByRole("tab", { name: "Promoções" }).click();
  await expect(page).toHaveURL(/aba=promocoes/);
  await expect(page.getByRole("region", { name: "Promoções de desconto" })).toBeVisible();
  if (process.env.PRINTS) await page.screenshot({ path: `${process.env.PRINTS}/planos-${info.project.name}.png` });
});

test("Mensagens: ao abrir uma mensagem a lista sai e ficam o editor e o celular ao vivo", async ({ page }) => {
  await page.goto("/ajustes/mensagens");
  // Início: lista + celular com a conversa inteira, sem editor nem folha
  const phone = page.getByRole("complementary", { name: "Como o cliente vê" });
  await expect(phone).toBeVisible();
  await expect(page.getByRole("region", { name: "Lembretes" })).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.getByRole("button", { name: "Editar 1º aviso" }).click();
  const aviso = page.getByRole("region", { name: "Editar 1º aviso" });
  await expect(aviso).toBeVisible();
  await expect(page.getByRole("region", { name: "Lembretes" })).toHaveCount(0);
  await aviso.getByRole("textbox", { name: "Mensagem" }).fill("Oi, {nome}! Amanhã tem {servico} às {hora} 💅");
  // O balão marcado no celular muda enquanto digita
  await expect(phone.getByText(/Oi, Maria! Amanhã tem Alongamento às 14:30 💅/)).toBeVisible();
  await phone.getByRole("radio", { name: "Já confirmou" }).click();
  await expect(phone.getByText("Oi, Maria! Amanhã tem Alongamento às 14:30 💅", { exact: true })).toBeVisible();

  // Voltar com texto sem salvar pede confirmação
  await aviso.getByRole("button", { name: "Todas as mensagens" }).click();
  const discard = page.getByRole("dialog", { name: "Descartar as mudanças?" });
  await expect(discard).toBeVisible();
  await discard.getByRole("button", { name: "Descartar" }).click();
  await expect(page.getByRole("region", { name: "Lembretes" })).toBeVisible();

  // Respostas na própria linha: o celular mostra o pedido do cliente e o texto em edição
  await page.getByRole("button", { name: "Editar Respostas do cliente" }).click();
  const respostas = page.getByRole("region", { name: "Editar Respostas do cliente" });
  await respostas.getByRole("button", { name: "Editar Reagendar" }).click();
  await respostas.getByRole("textbox", { name: "Resposta Reagendar" }).fill("Claro! Qual dia fica bom?");
  await expect(phone.getByText("Claro! Qual dia fica bom?")).toBeVisible();
  await expect(phone.getByText("Preciso remarcar", { exact: true })).toBeVisible();
  await respostas.getByRole("button", { name: "‹ Respostas do cliente" }).click();
  await page.getByRole("button", { name: "Todas as mensagens" }).click();

  await page.getByRole("button", { name: "Editar Remarcação" }).click();
  await expect(page.getByRole("region", { name: "Editar Remarcação" })).toBeVisible();
  await expect(phone.getByText("Quando você remarca")).toBeVisible();
});

test("Produtos: 4 números e tabela no desktop, sem rolagem horizontal", async ({ page }, info) => {
  await page.goto("/produtos");
  await page.getByRole("button", { name: "Cadastrar produto" }).click();
  const ficha = page.getByRole("dialog", { name: "Novo produto" });
  await ficha.getByLabel("Nome", { exact: true }).fill("Pomada");
  await ficha.getByLabel("Preço de venda (R$)").fill("4500");
  await ficha.getByRole("button", { name: "Cadastrar", exact: true }).click();
  await expect(page.getByText("Produto cadastrado", { exact: true })).toBeVisible();

  // "Chegou mercadoria" direto da linha da tabela: 5 a R$ 18,00
  const tabela = page.getByRole("table", { name: /Produtos com estoque/ });
  await tabela.getByRole("button", { name: "Chegou mercadoria: Pomada" }).click();
  const entrada = page.getByRole("dialog", { name: "Chegou mercadoria" });
  await entrada.getByLabel("Quantidade").fill("5");
  await entrada.getByLabel("Custo de cada (R$)").fill("1800");
  await entrada.getByRole("button", { name: "Somar 5 ao estoque" }).click();
  await expect(page.getByText("Estoque atualizado", { exact: true })).toBeVisible();

  const linha = tabela.getByRole("row", { name: /Pomada/ });
  await expect(linha).toContainText("5 un.");
  await expect(linha).toContainText(/R\$\s18,00/);
  await expect(linha).toContainText(/R\$\s45,00/);
  await expect(linha).toContainText("60%");
  await expect(page.getByRole("group", { name: "Valor em estoque (custo)" })).toContainText(/R\$\s90,00/);
  // "Vender" só chega com as vendas (Parte 2)
  await expect(page.getByRole("button", { name: /Vender/ })).toHaveCount(0);

  // A tabela tem rolagem própria por segurança, mas no tablet deitado e no desktop ela cabe inteira
  const sobra = await page.evaluate(() => {
    const t = document.querySelector<HTMLElement>("[data-tabela-produtos]")!;
    return {
      pagina: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      tabela: t.scrollWidth - t.clientWidth,
    };
  });
  expect(sobra, "estouro horizontal na página ou na tabela").toEqual({ pagina: 0, tabela: 0 });
  if (process.env.PRINTS) await page.screenshot({ path: `${process.env.PRINTS}/produtos-${info.project.name}.png` });
});
