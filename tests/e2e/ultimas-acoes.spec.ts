import { expect, test } from "./fixtures";
import { preencheAgendar } from "./agendar";
import { addDays, todayStr } from "../../src/lib/dates";

for (const viewport of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test(`Últimas ações em ${viewport.width} px: desfaz o agendamento e refaz`, async ({ page }) => {
    await page.setViewportSize(viewport);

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
    await page.getByRole("button", { name: "Agendar", exact: true }).last().click();
    await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
    await page.getByRole("button", { name: "Fechar" }).click();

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
    await expect(primeira.getByRole("status")).toContainText("Agendamento de Ana Lima cancelado");
    await expect(horario).toHaveCount(0);
    expect(await semRolagemLateral()).toBe(true);

    await primeira.getByRole("button", { name: "Refazer", exact: true }).click();
    await expect(primeira.getByRole("status")).toContainText("Ana Lima voltou para a agenda");
    await expect(horario).toHaveCount(1);
  });
}
