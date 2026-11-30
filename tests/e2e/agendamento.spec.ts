import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { addDays, todayStr } from "../../src/lib/dates";
import { preencheAgendar } from "./agendar";

async function servico(page: Page, nome: string, preco: string) {
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill(nome);
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill(preco);
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
}

/** Dois serviços e uma cliente pela interface, como a dona faria. */
async function prepara(page: Page) {
  await page.goto("/servicos");
  await servico(page, "Escova", "80,00");
  await servico(page, "Hidratação", "70,00");

  await page.goto("/clientes");
  await page.getByRole("button", { name: "Nova cliente" }).click();
  await page.getByLabel("Nome").fill("Ana Lima");
  await page.getByLabel("WhatsApp").fill("11987650000");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrada")).toBeVisible();
}

test("agenda dois serviços com desconto: soma duração e valor", async ({ page }) => {
  await prepara(page);
  // Expediente padrão fecha no domingo: pula para segunda
  let dia = addDays(todayStr(), 1);
  if (new Date(`${dia}T12:00:00Z`).getUTCDay() === 0) dia = addDays(dia, 1);
  await page.goto(`/calendario?d=${dia}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  const sheet = page.getByRole("dialog", { name: "Novo agendamento" });
  // Passo 1: uma pergunta por vez; tocar na cliente avança
  await expect(sheet.getByRole("heading", { name: "Para quem?" })).toBeVisible();
  await sheet
    .getByRole("button", { name: /Ana Lima/ })
    .last()
    .click();
  // Passo 2: vários serviços, total e duração no rodapé
  await expect(sheet.getByRole("heading", { name: "Qual serviço?" })).toBeVisible();
  await sheet.getByRole("button", { name: /Escova/ }).click();
  await sheet.getByRole("button", { name: /Hidratação/ }).click();
  await expect(sheet.getByText(/2 serviços · 2h/)).toBeVisible();
  await expect(sheet.getByText("R$ 150,00")).toBeVisible();
  await sheet.getByRole("button", { name: "Continuar" }).click();
  // Passo 3: só os horários livres que cabem; tocar num horário avança
  await expect(sheet.getByRole("heading", { name: "Quando?" })).toBeVisible();
  await expect(sheet.getByText(/Só aparecem horários com 2h livres/)).toBeVisible();
  await sheet.getByRole("group", { name: "Manhã" }).getByRole("button", { name: "10:00", exact: true }).click();
  // Passo 4: resumo com o total, desconto opcional num diálogo
  await expect(sheet.getByRole("heading", { name: "Tudo certo?" })).toBeVisible();
  await page.getByRole("button", { name: /^Desconto/ }).click();
  const desc = page.getByRole("dialog", { name: "Desconto" });
  await desc.getByLabel("Desconto em porcentagem").fill("10");
  await expect(desc.getByText(/fica R\$\s135,00/)).toBeVisible();
  await desc.getByRole("button", { name: "Aplicar" }).click();
  await expect(sheet.getByText("R$ 135,00").first()).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Agendar", exact: true })).toBeInViewport({ ratio: 0.99 });

  // Voltar e trocar o horário mantém o resto
  await sheet.getByRole("button", { name: /^Quando:/ }).click();
  await sheet.getByRole("group", { name: "Manhã" }).getByRole("button", { name: "10:00", exact: true }).click();
  await expect(sheet.getByText("R$ 135,00").first()).toBeVisible();

  await sheet.getByRole("button", { name: "Agendar", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();

  const bloco = page.getByRole("button", { name: /Ana Lima, Escova \+ Hidratação, 10:00/ });
  await expect(bloco).toBeVisible();
  await expect(page.getByText("R$ 135,00").first()).toBeVisible();
});

test("tocar num horário de Vagas abre o agendamento já preenchido", async ({ page }) => {
  await prepara(page);
  // Todos os dias abertos, para não depender do dia da semana de hoje
  await page.goto("/ajustes/expediente");
  for (let i = 0; i < 7; i++) {
    await page.locator(`input[name="open-${i}"]`).check();
    await page.locator(`select[name="opens-${i}"]`).selectOption("06:00");
    await page.locator(`select[name="closes-${i}"]`).selectOption("22:00");
  }
  await page.getByRole("button", { name: "Salvar expediente" }).click();
  await expect(page.getByText("Expediente salvo")).toBeVisible();

  await page.goto("/vagas");
  const slot = page.getByRole("button", { name: /^Agendar .* às 21:00$/ }).first();
  // Antes da hidratação o toque não abre a folha: repete até abrir
  const sheet = page.getByRole("dialog", { name: "Novo agendamento" });
  await expect(async () => {
    await slot.click({ timeout: 1000 });
    await expect(sheet).toBeVisible({ timeout: 1000 });
  }).toPass();
  // Serviço e horário vieram de Vagas: só falta a cliente
  await expect(sheet.getByRole("heading", { name: "Para quem?" })).toBeVisible();
  await sheet
    .getByRole("button", { name: /Ana Lima/ })
    .last()
    .click();
  await expect(sheet.getByRole("heading", { name: "Tudo certo?" })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /^Quando: .* 21:00–22:00/ })).toBeVisible();
  await expect(sheet.getByText("R$ 80,00").first()).toBeVisible();
});

test("ajusta a duração no Tudo certo?: término muda, valor não, e avisa conflito com o próximo", async ({ page }) => {
  await prepara(page);
  let dia = addDays(todayStr(), 1);
  if (new Date(`${dia}T12:00:00Z`).getUTCDay() === 0) dia = addDays(dia, 1);
  await page.goto(`/calendario?d=${dia}`);
  const sheet = page.getByRole("dialog", { name: "Novo agendamento" });
  const agendar = sheet.getByRole("button", { name: "Agendar", exact: true });

  // Próximo horário: Escova às 11:00
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente: /Ana Lima/, servicos: [/Escova/], hora: "11:00" });
  await agendar.click();
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();

  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente: /Ana Lima/, servicos: [/Escova/], hora: "09:00" });
  const duracao = sheet.getByRole("group", { name: "Duração" });
  // Padrão: duração do catálogo, sem "Voltar ao padrão"
  await expect(duracao).toContainText("1h");
  await expect(sheet.getByRole("button", { name: /^Quando: .* 09:00–10:00/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Voltar ao padrão" })).toHaveCount(0);

  // + muda só o término; o valor do serviço continua
  await duracao.getByRole("button", { name: "Aumentar 15 minutos" }).click();
  await expect(duracao).toContainText("1h15");
  await expect(sheet.getByRole("button", { name: /^Quando: .* 09:00–10:15/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Voltar ao padrão" })).toBeVisible();
  await expect(sheet.getByText("R$ 80,00").first()).toBeVisible();

  // 2h15 atravessa a Escova das 11:00: aviso e Agendar desabilitado
  for (let i = 0; i < 4; i++) await duracao.getByRole("button", { name: "Aumentar 15 minutos" }).click();
  await expect(duracao).toContainText("2h15");
  await expect(sheet.getByRole("alert").filter({ hasText: /esbarra no próximo: Ana, Escova às 11:00/ })).toBeVisible();
  await expect(agendar).toBeDisabled();

  // Voltar ao padrão tira o aviso; 1h30 cabe (termina 10:30)
  await sheet.getByRole("button", { name: "Voltar ao padrão" }).click();
  await expect(sheet.getByRole("alert").filter({ hasText: /esbarra/ })).toHaveCount(0);
  await duracao.getByRole("button", { name: "Aumentar 15 minutos" }).click();
  await duracao.getByRole("button", { name: "Aumentar 15 minutos" }).click();
  await expect(sheet.getByRole("button", { name: /^Quando: .* 09:00–10:30/ })).toBeVisible();
  await expect(agendar).toBeEnabled();
  await agendar.click();
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();

  // Gravou a duração: o bloco vai das 09:00 às 10:30
  await expect(page.getByRole("button", { name: /Ana Lima, Escova, 09:00 a 10:30/ })).toBeVisible();
});

test("extra no Tudo certo?: só números, soma no total, aparece no card e no histórico", async ({ page }) => {
  await prepara(page);
  let dia = addDays(todayStr(), 1);
  if (new Date(`${dia}T12:00:00Z`).getUTCDay() === 0) dia = addDays(dia, 1);
  await page.goto(`/calendario?d=${dia}`);
  const sheet = page.getByRole("dialog", { name: "Novo agendamento" });
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente: /Ana Lima/, servicos: [/Escova/], hora: "14:00" });

  // Sem extra: botão tracejado com "Opcional"
  await sheet.getByRole("button", { name: /\+ Valor adicional/ }).click();
  const folha = page.getByRole("dialog", { name: "Valor adicional" });
  const aplicar = folha.getByRole("button", { name: "Aplicar" });
  const valor = folha.getByRole("textbox", { name: "Valor adicional em reais" });
  await expect(aplicar).toBeDisabled();
  // Letras não entram; vírgula com até 2 casas
  await valor.pressSequentially("ab2c0,5x55");
  await expect(valor).toHaveValue("20,55");
  await valor.fill("0");
  await expect(aplicar).toBeDisabled();
  await valor.fill("20");
  await folha.getByRole("textbox", { name: /Descrição/ }).fill("Hidratação");
  await aplicar.click();

  // Resumo: Escova R$ 80 + Hidratação R$ 20 − desconto R$ 10 = R$ 90
  await expect(sheet.getByRole("button", { name: /Valor adicional.*\+ R\$\s20,00/ })).toBeVisible();
  await page.getByRole("button", { name: /^Desconto/ }).click();
  const desc = page.getByRole("dialog", { name: "Desconto" });
  await desc.getByRole("button", { name: "Em R$" }).click();
  await desc.getByLabel("Desconto em reais").fill("10");
  await desc.getByRole("button", { name: "Aplicar" }).click();
  await expect(sheet.getByText("Hidratação").first()).toBeVisible();
  await expect(sheet.getByText("R$ 90,00").first()).toBeVisible();

  await sheet.getByRole("button", { name: "Agendar", exact: true }).click();
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();

  // Card: valor final e a linha do extra
  await page.getByRole("button", { name: /Ana Lima, Escova, 14:00/ }).click();
  await expect(page.getByText(/Valor adicional:\s*Hidratação/)).toBeVisible();
  await expect(page.getByText("+ R$ 20,00").first()).toBeVisible();
  await expect(page.getByText("R$ 90,00").first()).toBeVisible();
  await page.keyboard.press("Escape");

  // Histórico da cliente
  await page.goto("/clientes");
  const cartao = page.getByRole("dialog", { name: "Ana Lima" });
  await expect(async () => {
    await page.getByRole("button", { name: /^Ana Lima/ }).click({ timeout: 1000 });
    await expect(cartao).toBeVisible({ timeout: 1000 });
  }).toPass();
  await cartao.getByRole("button", { name: "Histórico" }).click();
  await expect(page.getByRole("dialog", { name: "Histórico de Ana" }).getByText("Hidratação + R$ 20,00")).toBeVisible();
});

test("agendar: sem cliente, 'Nova cliente' cadastra na própria folha e já segue com ela escolhida", async ({
  page,
}) => {
  const shots = process.env.SHOTS_DIR;
  if (shots)
    await page.addInitScript(() =>
      localStorage.setItem(
        "mimo:install-nudge",
        new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()),
      ),
    );
  await page.goto("/servicos");
  await servico(page, "Escova", "80,00");
  let dia = addDays(todayStr(), 1);
  if (new Date(`${dia}T12:00:00Z`).getUTCDay() === 0) dia = addDays(dia, 1);
  await page.goto(`/calendario?d=${dia}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  const sheet = page.getByRole("dialog", { name: "Novo agendamento" });
  await expect(sheet.getByText("Cadastre ao menos uma cliente (em Clientes).", { exact: true })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/agendar-1-sem-cliente.png` });
  await sheet.getByRole("button", { name: "Nova cliente" }).click();
  const nova = page.getByRole("dialog", { name: "Nova cliente" });
  await nova.getByLabel("Nome").fill("Bia Nova");
  await nova.getByLabel("Instagram").fill("bia.nova");
  await nova.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrada")).toBeVisible();
  // Cliente já escolhida: pula "Para quem?" e cai no serviço
  await expect(sheet.getByRole("heading", { name: "Qual serviço?" })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/agendar-3-cliente-escolhida.png` });
});

test("agendar: 'Não achou? Nova cliente' aparece no 'Para quem?' e cadastra sem sair", async ({ page }) => {
  const shots = process.env.SHOTS_DIR;
  if (shots)
    await page.addInitScript(() =>
      localStorage.setItem(
        "mimo:install-nudge",
        new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()),
      ),
    );
  await prepara(page);
  let dia = addDays(todayStr(), 1);
  if (new Date(`${dia}T12:00:00Z`).getUTCDay() === 0) dia = addDays(dia, 1);
  await page.goto(`/calendario?d=${dia}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  const sheet = page.getByRole("dialog", { name: "Novo agendamento" });
  await expect(sheet.getByRole("heading", { name: "Para quem?" })).toBeVisible();
  if (shots) await page.screenshot({ path: `${shots}/agendar-2-para-quem.png` });
  await sheet.getByRole("button", { name: "Não achou? Nova cliente" }).click();
  const nova = page.getByRole("dialog", { name: "Nova cliente" });
  await nova.getByLabel("Nome").fill("Carla Insta");
  await nova.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrada")).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "Qual serviço?" })).toBeVisible();
});
