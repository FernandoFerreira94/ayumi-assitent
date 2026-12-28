import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { confirmaAgendamento, preencheAgendar } from "./agendar";
import { confirmaConferencia } from "./conferencia";
import { addDays, todayStr } from "../../src/lib/dates";

async function prepara(page: Page) {
  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Escova");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("80,00");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();

  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome").fill("Bia Souza");
  await page.getByLabel("WhatsApp").fill("11987651111");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();
}

async function agenda(page: Page, dia: string, hora: string, pago: boolean | "sinal" | "pedir") {
  await page.goto(`/calendario?d=${dia}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente: /Bia Souza/, servicos: [/Escova/], hora });
  if (pago === "sinal" || pago === "pedir") {
    await page.getByRole("button", { name: /^Sinal/ }).click();
    const s = page.getByRole("dialog", { name: "Sinal" });
    // "Pedir ao cliente" é o padrão, com a sugestão de Ajustes > Pagamentos: 30% de R$ 80 = R$ 24
    await expect(s.getByRole("button", { name: "Pedir ao cliente" })).toHaveAttribute("aria-pressed", "true");
    await expect(s.getByLabel("Valor do sinal")).toHaveValue("24,00");
    await s.getByLabel("Valor do sinal").fill("30,00");
    await expect(s.getByText(/Falta R\$\s50,00 no dia/)).toBeVisible();
    if (pago === "sinal") {
      await s.getByRole("button", { name: "Já recebi" }).click();
      await s.getByRole("button", { name: "Pix" }).click();
    } else {
      // vai no WhatsApp com o Pix, sem forma de pagamento
      await expect(s.getByText(/a receber/)).toBeVisible();
      await expect(s.getByRole("group", { name: "Forma de pagamento" })).toHaveCount(0);
    }
    await s.getByRole("button", { name: "Pronto" }).click();
    await expect(
      page.getByRole("button", { name: pago === "sinal" ? /Sinal.*Recebido R\$\s30,00/ : /Sinal.*Pedir R\$\s30,00/ }),
    ).toBeVisible();
  } else if (pago) {
    await page.getByRole("button", { name: /Já pagou tudo/ }).click();
    const s = page.getByRole("dialog", { name: "Já pagou tudo?" });
    await s.getByRole("button", { name: "Pix" }).click();
    await s.getByRole("button", { name: "Marcar como pago" }).click();
  }
  await confirmaAgendamento(page);
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();
}

test("marca pago adiantado ao agendar e depois pelo Financeiro", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 1);
  await agenda(page, dia, "10:00", true);
  await page.getByRole("button", { name: /Bia Souza, Escova, 10:00/ }).click();
  await expect(page.getByRole("button", { name: /Pago adiantado · Pix/ })).toBeVisible();
  await page.keyboard.press("Escape");

  await agenda(page, dia, "14:00", false);
  await page.getByRole("button", { name: /Bia Souza, Escova, 14:00/ }).click();
  await expect(page.getByRole("button", { name: /A pagar.*Marcar pago/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // Financeiro do mês do atendimento: só os números; "A receber" leva a Pagamentos no mesmo mês
  await page.goto(`/financeiro?m=${dia.slice(0, 7)}`);
  await page.getByRole("link", { name: /A receber.*1 atendimento/ }).click();
  await expect(page).toHaveURL(new RegExp(`/pagamentos\\?aba=receber&m=${dia.slice(0, 7)}`));
  await page
    .getByRole("region", { name: "A receber" })
    .getByRole("button", { name: /Bia Souza/ })
    .click();
  await page.getByRole("dialog").getByRole("button", { name: "Já pagou" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Dinheiro" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Pagamento marcado")).toBeVisible();
  await expect(page.getByText("Ninguém com pagamento em aberto nesse mês.")).toBeVisible();
  await page.goto(`/financeiro?m=${dia.slice(0, 7)}`);
  await expect(page.getByRole("link", { name: /A receber.*0 atendimentos/ })).toBeVisible();
});

test("sinal ao agendar, receber o resto depois e ver o caixa do mês", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 1);
  await agenda(page, dia, "11:00", "sinal");
  await page.getByRole("button", { name: /Bia Souza, Escova, 11:00/ }).click();
  const selo = page.getByRole("button", { name: /Sinal R\$\s30,00 · falta R\$\s50,00.*Receber o resto/ });
  await expect(selo).toBeVisible();
  await selo.click();
  const folha = page.getByRole("dialog", { name: /Pagamento de Bia/ });
  await expect(folha.getByText("Sinal pago")).toBeVisible();
  // abre em "Já pagou": receber o resto em dinheiro
  await folha.getByRole("button", { name: "Dinheiro" }).click();
  await folha.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Pagamento marcado")).toBeVisible();

  await page.goto(`/financeiro?m=${todayStr().slice(0, 7)}`);
  // Entrou hoje: R$ 30 do sinal + R$ 50 do resto
  await expect(page.getByText("Entrou no caixa").locator("..")).toContainText(/R\$\s80,00/);
});

test("pedir sinal ao agendar: fica a receber até marcar Sinal recebido", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 1);
  await agenda(page, dia, "15:00", "pedir");
  await page.getByRole("button", { name: /Bia Souza, Escova, 15:00/ }).click();
  const selo = page.getByRole("button", { name: /Sinal pedido R\$\s30,00.*Sinal recebido/ });
  await expect(selo).toBeVisible();
  await selo.click();
  const folha = page.getByRole("dialog", { name: /Pagamento de Bia/ });
  // abre no sinal com o valor pedido
  const valor = folha.getByLabel("Valor do sinal");
  await expect(valor).toHaveValue("30,00");
  // Só números e a vírgula entra sozinha: apaga e digita 3500 = 35,00 (letras somem)
  await valor.clear();
  await expect(valor).toHaveValue("");
  await valor.pressSequentially("3a5x00");
  await expect(valor).toHaveValue("35,00");
  await folha.getByRole("button", { name: "Pix" }).click();
  await folha.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Sinal marcado")).toBeVisible();
  await expect(page.getByRole("button", { name: /Sinal R\$\s35,00 · falta R\$\s45,00/ })).toBeVisible();
});

test("card do dia mostra o selo de pago e de sinal; a pagar fica igual", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 1);
  await agenda(page, dia, "10:00", "sinal");
  await agenda(page, dia, "13:00", true);
  await agenda(page, dia, "16:00", false);
  await page.goto(`/calendario?d=${dia}`);

  const sinal = page.getByRole("button", { name: /Bia Souza, Escova, 10:00/ });
  await expect(sinal).toHaveAttribute("aria-label", /sinal de R\$\s30,00 pago, falta R\$\s50,00/);
  await expect(sinal.locator('.ag-pay[data-pay="deposit"]')).toContainText(/R\$\s30,00\s*de 80/);
  await expect(sinal.locator(".sub")).toContainText(/Sinal pago · falta R\$\s50,00/);

  const pago = page.getByRole("button", { name: /Bia Souza, Escova, 13:00/ });
  await expect(pago).toHaveAttribute("aria-label", /, pago/);
  await expect(pago.locator('.ag-pay[data-pay="paid"]')).toContainText(/R\$\s80,00/);
  await expect(pago.locator(".sub")).toContainText("Pago · Pix");

  const aPagar = page.getByRole("button", { name: /Bia Souza, Escova, 16:00/ });
  await expect(aPagar.locator("i")).toContainText(/R\$\s80,00/);
  await expect(aPagar.locator(".ag-pay")).toHaveCount(0);
});

test("cancelar o que já foi pago vira crédito, que dá para devolver na ficha", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 3);
  await agenda(page, dia, "10:00", true);
  await page.getByRole("button", { name: /Bia Souza, Escova, 10:00/ }).click();
  await page.getByRole("button", { name: "Cancelar" }).click();
  // Horário futuro: o resumo diz o destino do pago e oferece o aviso (a dona escolhe; nada vai marcado)
  const pergunta = page.getByRole("alertdialog", { name: "Cancelar este horário?" });
  await expect(pergunta).toContainText(/R\$\s80,00 viram crédito para Bia/);
  await pergunta.getByRole("checkbox", { name: "Avisar Bia no WhatsApp" }).check();
  await confirmaConferencia(page, "Cancelar horário", pergunta);
  // com 24 h ou mais de antecedência, tudo vira crédito (Ajustes > Pagamentos)
  await expect(page.getByText(/Agendamento cancelado\. R\$\s80,00 virou crédito do cliente/)).toBeVisible();

  await page.goto("/clientes");
  const cartao = page.getByRole("dialog", { name: "Bia Souza" });
  await expect(async () => {
    await page.getByRole("button", { name: /^Bia Souza/ }).click({ timeout: 1000 });
    await expect(cartao).toBeVisible({ timeout: 1000 });
  }).toPass();
  const carteira = cartao.getByRole("region", { name: "Crédito do cliente" });
  await expect(carteira).toContainText(/R\$\s80,00/);
  await expect(carteira).toContainText("Cancelou");
  await carteira.getByRole("button", { name: "Devolver" }).click();
  const folha = page.getByRole("dialog", { name: "Devolver para Bia" });
  await folha.getByLabel("Valor a devolver").fill("30,00");
  await folha.getByRole("button", { name: "Devolver", exact: true }).click();
  await expect(page.getByText("Devolvido para Bia")).toBeVisible();
  await expect(carteira).toContainText(/R\$\s50,00/);
});

test("Editar soma valor adicional em atendimento pago: sai de Pago e a diferença fica a receber", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 2);
  await agenda(page, dia, "10:00", true);
  await page.getByRole("button", { name: /Bia Souza, Escova, 10:00/ }).click();
  await expect(page.getByRole("button", { name: /Pago adiantado · Pix/ })).toBeVisible();

  await page.getByRole("button", { name: "Editar" }).click();
  const folha = page.getByRole("dialog", { name: "Editar Bia" });
  await expect(folha.getByText(/Pago · R\$\s80,00/)).toBeVisible();
  await folha.getByRole("button", { name: /^Adicional/ }).click();
  // Máscara de reais: 2000 vira 20,00
  await folha.getByLabel("Valor adicional em reais").pressSequentially("2000");
  await expect(folha.getByLabel("Valor adicional em reais")).toHaveValue("20,00");
  await folha.getByRole("textbox", { name: /Descrição/ }).fill("Hidratação");
  await expect(folha.getByText("R$ 100,00")).toBeVisible();
  await expect(folha.getByText(/Sai de Pago: R\$\s20,00 ficam a receber/)).toBeVisible();
  await folha.getByRole("button", { name: "Salvar" }).click();
  // Mudou o total: pergunta se avisa a cliente
  await folha.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText(/Saiu de Pago: falta receber R\$\s20,00\. Bia não recebe mensagem/)).toBeVisible();

  // O que ela pagou continua no extrato e o resto aparece para receber
  await expect(page.getByRole("button", { name: /Sinal R\$\s80,00 · falta R\$\s20,00/ }).first()).toBeVisible();
});

test("Editar baixa o valor de um pago: a diferença vira crédito da cliente, sem travar", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 4);
  await agenda(page, dia, "10:00", true);
  await page.getByRole("button", { name: /Bia Souza, Escova, 10:00/ }).click();
  await page.getByRole("button", { name: "Editar" }).click();
  const folha = page.getByRole("dialog", { name: "Editar Bia" });
  if (process.env.PRINTS) {
    await expect(folha.getByText(/Pago · R\$\s80,00/)).toBeVisible();
    await page.screenshot({ path: `${process.env.PRINTS}/1-editar.png` });
  }
  await folha.getByRole("button", { name: /^Desconto/ }).click();
  await folha.getByRole("button", { name: "Em R$" }).click();
  await folha.getByLabel("Desconto em reais").pressSequentially("2000");
  const credito = folha.getByRole("region", { name: "Crédito do cliente" });
  await expect(credito).toContainText(/R\$\s20,00 viram crédito de Bia/);
  await expect(folha.getByText("R$ 60,00", { exact: true })).toBeVisible();
  // Escolher devolver muda o texto; voltar para crédito
  await credito.getByRole("button", { name: "Devolver agora" }).click();
  await expect(credito).toContainText(/R\$\s20,00 voltam para Bia/);
  await credito.getByRole("button", { name: "Deixar como crédito" }).click();
  if (process.env.PRINTS) {
    await credito.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.PRINTS}/2-credito.png` });
  }
  await folha.getByRole("button", { name: "Salvar" }).click();
  await folha.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText(/R\$\s20,00 viraram crédito de Bia\. Bia não recebe mensagem/)).toBeVisible();
  if (process.env.PRINTS) await page.screenshot({ path: `${process.env.PRINTS}/3-salvo.png` });

  await page.goto("/clientes");
  const cartao = page.getByRole("dialog", { name: "Bia Souza" });
  await expect(async () => {
    await page.getByRole("button", { name: /^Bia Souza/ }).click({ timeout: 1000 });
    await expect(cartao).toBeVisible({ timeout: 1000 });
  }).toPass();
  const carteira = cartao.getByRole("region", { name: "Crédito do cliente" });
  await expect(carteira).toContainText(/R\$\s20,00/);
  await expect(carteira).toContainText("Valor do atendimento baixou");
  if (process.env.PRINTS) {
    await carteira.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${process.env.PRINTS}/4-ficha.png` });
  }
});
