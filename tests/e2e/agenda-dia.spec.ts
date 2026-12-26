import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { preencheAgendar } from "./agendar";
import { confirmaConferencia } from "./conferencia";
import { addDays, todayStr } from "../../src/lib/dates";

/** Serviço e cliente pela interface, como a dona faria. */
async function prepara(page: Page) {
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
}

async function agenda(page: Page, dia: string, hora: string) {
  await page.goto(`/calendario?d=${dia}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente: /Ana Lima/, servicos: [/Escova/], hora });
  await page.getByRole("button", { name: "Agendar", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();
}

test("horário fora da meia hora continua o mesmo ao abrir Remarcar", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 1);
  await agenda(page, dia, "09:00");

  // Setas do teclado movem de 15 em 15, como o arraste
  const bloco = page.getByRole("button", { name: /Ana Lima, Escova, 09:00/ });
  await bloco.focus();
  await page.keyboard.press("ArrowDown");
  // Horário novo: o resumo aparece antes de salvar, com o aviso desmarcado
  const resumo = page.getByRole("alertdialog", { name: "Remarcar para este horário?" });
  await expect(resumo.getByRole("checkbox", { name: "Avisar Ana no WhatsApp" })).not.toBeChecked();
  await confirmaConferencia(page, "Remarcar", resumo);
  await expect(page.getByText("Ana foi para 09:15")).toBeVisible();

  await page.getByRole("button", { name: /Ana Lima, Escova, 09:15/ }).click();
  await page.getByRole("button", { name: "Remarcar" }).click();
  await expect(page.getByLabel("Horário")).toHaveValue("09:15");
});

test("Remarcar pergunta se avisa a cliente ao salvar um horário novo", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 3);
  await agenda(page, dia, "11:00");

  await page.getByRole("button", { name: /Ana Lima, Escova, 11:00/ }).click();
  await page.getByRole("button", { name: "Remarcar" }).click();
  // Sem checkbox: o aviso não vai marcado
  await expect(page.getByRole("switch", { name: "Avisar o cliente no WhatsApp" })).toHaveCount(0);
  await page.getByLabel("Horário").selectOption("12:00");
  await page.getByRole("button", { name: "Salvar" }).click();
  const resumo = page.getByRole("alertdialog", { name: "Remarcar para este horário?" });
  await expect(resumo.getByRole("checkbox", { name: "Avisar Ana no WhatsApp" })).not.toBeChecked();
  // Voltar não salva nada
  await resumo.getByRole("button", { name: "Voltar" }).click();
  await expect(page.getByRole("button", { name: "Salvar" })).toBeVisible();
  await page.getByRole("button", { name: "Salvar" }).click();
  await confirmaConferencia(page, "Remarcar");
  await expect(page.getByText("Agendamento atualizado")).toBeVisible();
});

test("o dia abre no topo, sem rolar sozinho", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 2);
  await agenda(page, dia, "18:00");

  await page.goto(`/calendario?d=${dia}`);
  await expect(page.getByRole("button", { name: /Ana Lima, Escova, 18:00/ })).toBeAttached();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("Faltou fica desligado antes do horário, com a dica", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 1);
  await agenda(page, dia, "10:00");

  await page.getByRole("button", { name: /Ana Lima, Escova, 10:00/ }).click();
  await expect(page.getByRole("button", { name: "Faltou" })).toBeDisabled();
  await expect(page.getByText("Faltou: disponível a partir das 10:00")).toBeVisible();
});

test("Faltou mostra Desfazer e volta ao status anterior", async ({ page }) => {
  await prepara(page);
  // Só dá para marcar falta depois do horário: agenda num dia que já passou.
  // Ao abrir a agenda o sistema conclui o que já terminou, então a falta sai do grupo "Trocar status".
  const dia = addDays(todayStr(), -1);
  await agenda(page, dia, "10:00");
  await page.reload();

  await page.getByRole("button", { name: /Ana Lima, Escova, 10:00/ }).click();
  await expect(page.getByText("Escova · Concluído pelo sistema").first()).toBeVisible();
  await page.getByRole("button", { name: "Faltou" }).click();
  await expect(page.getByRole("alertdialog", { name: "Marcar que Ana faltou?" })).toBeVisible();
  await confirmaConferencia(page, "Marcar falta");
  await expect(page.getByText("Marcado como faltou")).toBeVisible();
  await page.getByRole("button", { name: "Desfazer" }).click();
  // Volta a concluído (o Faltou fecha a ficha; o aviso confirma) e a troca feita pela dona tira o "pelo sistema"
  await expect(page.getByText("Concluído", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: /Ana Lima, Escova, 10:00/ }).click();
  await expect(page.getByText("Escova · Concluído", { exact: true }).first()).toBeVisible();
});

test("Editar muda valor adicional, desconto e observação sem mandar mensagem", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 4);
  await agenda(page, dia, "15:00");

  await page.getByRole("button", { name: /Ana Lima, Escova, 15:00/ }).click();
  await page.getByRole("button", { name: "Editar" }).click();
  const folha = page.getByRole("dialog", { name: "Editar Ana" });
  await expect(folha.getByText("Total")).toBeVisible();
  // Lista agrupada: Desconto e Adicional abrem logo abaixo da linha
  await folha.getByRole("button", { name: /^Desconto/ }).click();
  await folha.getByRole("button", { name: "Em %" }).click();
  await folha.getByLabel("Desconto em porcentagem").fill("10");
  await folha.getByRole("button", { name: /^Adicional/ }).click();
  await folha.getByLabel("Valor adicional em reais").fill("2000");
  await folha.getByLabel("Observação").fill("Cliente antiga");
  // R$ 80 − 10% + R$ 20 = R$ 92
  await expect(folha.getByText("R$ 92,00")).toBeVisible();
  await folha.getByRole("button", { name: "Aumentar 15 minutos" }).click();
  await expect(folha.getByText("· até 16:15")).toBeVisible();
  // Sem interruptor: ao salvar, pergunta se avisa (nada marcado)
  await expect(folha.getByRole("switch", { name: "Avisar o cliente no WhatsApp" })).toHaveCount(0);
  await folha.getByRole("button", { name: "Salvar" }).click();
  await expect(folha.getByRole("alertdialog", { name: "Avisar Ana do que mudou?" })).toBeVisible();
  await folha.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText("Agendamento atualizado")).toBeVisible();
  await expect(page.getByText("Ana não recebe mensagem por isso.")).toBeVisible();

  // O cartão aberto já mostra o que mudou (a agenda revalida)
  await expect(page.getByText("Cliente antiga").first()).toBeVisible();
  await expect(page.getByText("+ R$ 20,00").first()).toBeVisible();
});

test("Editar troca a cliente e o serviço do agendamento", async ({ page }) => {
  await prepara(page);
  // Segunda cliente e segundo serviço
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome").fill("Bia Souza");
  await page.getByLabel("WhatsApp").fill("11987651111");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();
  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Hidratação");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("40,00");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();

  const dia = addDays(todayStr(), 5);
  await agenda(page, dia, "10:00");
  await page.getByRole("button", { name: /Ana Lima, Escova, 10:00/ }).click();
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  const folha = page.getByRole("dialog", { name: "Editar Ana" });

  await folha.getByRole("button", { name: /^Cliente:/ }).click();
  await page.getByRole("button", { name: /Bia Souza/ }).click();
  await folha.getByRole("button", { name: /Adicionar serviço/ }).click();
  await folha.getByRole("button", { name: /^Serviço 2:/ }).click();
  await page.getByRole("button", { name: /Hidratação/ }).click();
  // R$ 80 + R$ 40 = R$ 120; 1h + 1h
  await expect(folha.getByText("R$ 120,00")).toBeVisible();
  await expect(folha.getByText("· até 12:00")).toBeVisible();
  await folha.getByRole("button", { name: "Salvar" }).click();
  await folha.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText("Agendamento atualizado")).toBeVisible();
  await expect(page.getByText("Bia Souza").first()).toBeVisible();
  await expect(page.getByText("Escova + Hidratação").first()).toBeVisible();
});

test("Editar muda o dia e o horário e pergunta se avisa a cliente", async ({ page }) => {
  await prepara(page);
  const dia = addDays(todayStr(), 6);
  await agenda(page, dia, "09:00");
  await page.getByRole("button", { name: /Ana Lima, Escova, 09:00/ }).click();
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  const folha = page.getByRole("dialog", { name: "Editar Ana" });
  await expect(folha.getByText("Total")).toBeVisible();
  await expect(folha.getByLabel("Dia")).toHaveValue(dia);
  await folha.getByLabel("Horário").selectOption("14:00");
  await expect(folha.getByText("· até 15:00")).toBeVisible();
  await folha.getByRole("button", { name: "Salvar" }).click();
  await expect(folha.getByRole("alertdialog", { name: "Avisar Ana do novo horário?" })).toBeVisible();
  // Voltar não salva nada
  await folha.getByRole("button", { name: "Voltar" }).click();
  await folha.getByRole("button", { name: "Salvar" }).click();
  await folha.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText("Agendamento atualizado")).toBeVisible();
  await expect(page.getByText("14:00 · Ana Lima")).toBeVisible();
});
