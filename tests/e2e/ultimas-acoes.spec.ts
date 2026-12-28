import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { confirmaAgendamento, preencheAgendar } from "./agendar";
import { confirmaConferencia } from "./conferencia";
import { addDays, todayStr } from "../../src/lib/dates";

test.use({ pilula: true });

/** Cria o serviço e o cliente e marca Ana Lima às 09:00, sem recarregar depois de agendar. */
async function marcaHorario(page: Page) {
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
  await confirmaAgendamento(page);
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();
}

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test(`Últimas ações em ${viewport.width} px: desfaz o agendamento e refaz`, async ({ page }) => {
    await page.setViewportSize(viewport);

    await marcaHorario(page);

    // Com a folha aberta o resto da tela fica escondido do leitor: `includeHidden` enxerga o calendário atrás
    const horario = page.getByRole("button", { name: /Ana Lima, Escova, 09:00/, includeHidden: true });
    await expect(horario).toHaveCount(1);

    await page.evaluate(() => window.dispatchEvent(new CustomEvent("bubbly:ultimas-acoes")));
    const folha = page.getByRole("dialog", { name: "Últimas ações" });
    const primeira = folha.getByRole("listitem").first();
    await expect(primeira).toContainText("Marcou Ana Lima");
    const semRolagemLateral = () =>
      page.evaluate(() => {
        const sheet = document.querySelector('[role="dialog"]')!;
        const inside = [sheet, ...sheet.querySelectorAll("*")].filter(
          (el) => getComputedStyle(el).overflowY === "auto" && el.scrollWidth > el.clientWidth,
        );
        return document.documentElement.scrollWidth <= document.documentElement.clientWidth && !inside.length;
      });
    expect(await semRolagemLateral()).toBe(true);

    await primeira.getByRole("button", { name: "Desfazer", exact: true }).click();
    const resumo = page.getByRole("alertdialog", { name: "Desfazer esta ação?" });
    await expect(resumo).toContainText("O horário é cancelado e fica livre.");
    await confirmaConferencia(page, "Desfazer", resumo);
    await expect(primeira.getByRole("status")).toContainText("Agendamento de Ana Lima cancelado");
    await expect(horario).toHaveCount(0);
    expect(await semRolagemLateral()).toBe(true);

    await primeira.getByRole("button", { name: "Refazer", exact: true }).click();
    const refazer = page.getByRole("alertdialog", { name: "Refazer esta ação?" });
    await expect(refazer).toContainText("O horário volta para a agenda.");
    await confirmaConferencia(page, "Refazer", refazer);
    await expect(primeira.getByRole("status")).toContainText("Ana Lima voltou para a agenda");
    await expect(horario).toHaveCount(1);
  });

  test(`Últimas ações em ${viewport.width} px: pílula, aba no sino e busca`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await marcaHorario(page);

    // A pílula chega com a própria ação, sem recarregar a página
    const pilula = page.getByRole("button", { name: "Últimas ações: Marcou Ana Lima" });
    await expect(pilula).toBeVisible();
    await expect(pilula).toHaveText("Marcou Ana");

    const folha = page.getByRole("dialog", { name: "Últimas ações" });
    await pilula.click();
    await expect(folha.getByRole("listitem").first().getByRole("button", { name: "Desfazer", exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(folha).toBeHidden();
    await expect(pilula).toHaveCount(0);

    await page.getByRole("button", { name: /^Notificações/ }).click();
    const sino = page.getByRole("dialog", { name: "Notificações" });
    await sino.getByRole("tab", { name: "O que eu fiz" }).click();
    await sino.getByRole("button", { name: /Marcou Ana Lima/ }).click();
    await expect(sino).toBeHidden();
    await expect(folha).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(folha).toBeHidden();

    // Desfazer pela aba do sino: o sino fecha e a folha já abre com o resumo
    await page.getByRole("button", { name: /^Notificações/ }).click();
    await sino.getByRole("tab", { name: "O que eu fiz" }).click();
    await sino.getByRole("button", { name: "Desfazer", exact: true }).click();
    await expect(sino).toBeHidden();
    const pergunta = page.getByRole("alertdialog", { name: "Desfazer esta ação?" });
    await expect(pergunta).toContainText("Marcou Ana Lima");
    await pergunta.getByRole("button", { name: "Voltar" }).click();
    // A folha de baixo só volta a responder quando o resumo termina de sair
    await expect(folha.getByRole("button", { name: "Desfazer", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(folha).toBeHidden();

    await page.getByRole("button", { name: /^Buscar no Bubbly/ }).first().click();
    await page.getByRole("combobox").fill("desfazer");
    await page.getByRole("option", { name: /Últimas ações/ }).first().click();
    await expect(folha).toBeVisible();
  });
}
