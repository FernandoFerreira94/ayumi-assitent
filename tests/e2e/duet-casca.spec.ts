import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures";
import { tecladoFalso } from "./teclado-falso";

// Casca do Duet: só contas com a chave (DUET) e só no celular
test.describe("com a chave", () => {
  test.use({ conta: "e2e-duet" });
  test.describe.configure({ mode: "default" });
  // O convite de instalar (uma vez por dia, no navegador) cobre o topo por alguns segundos
  test.beforeEach(({ context }) =>
    context.addInitScript(() => localStorage.setItem("mimo:install-nudge", new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()))),
  );

  const nav = (page: Page) => page.getByRole("navigation", { name: "Navegação" });

  test("abas trocam de tela, o círculo abre o Financeiro e a seta devolve", async ({ page }) => {
    await page.goto("/agenda");
    await nav(page).getByRole("link", { name: "Clientes" }).click();
    await expect(page).toHaveURL(/\/clientes$/);
    await nav(page).getByRole("link", { name: "Financeiro" }).click();
    await expect(page).toHaveURL(/\/financeiro$/);
    await expect(page.getByRole("heading", { level: 1, name: "Financeiro" })).toBeVisible();
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Serviços" }).click();
    await expect(page).toHaveURL(/\/servicos$/);
    await expect(page.locator("html")).not.toHaveAttribute("data-palco");
    await page.getByRole("button", { name: "Voltar" }).click();
    await expect(page).toHaveURL(/\/financeiro$/);
    await expect(page.locator("html")).not.toHaveAttribute("data-rumo");
  });

  test("escrevendo, as abas somem e o campo fica acima do teclado", async ({ page, context }) => {
    await tecladoFalso(context);
    await page.goto("/agenda");
    const campo = page.getByRole("textbox", { name: "Mensagem para a Bubbly" });
    await campo.click();
    await page.evaluate(() => (window as unknown as { __teclado: (n: number) => void }).__teclado(320));
    await expect(page.getByTestId("duet-barra")).toHaveAttribute("data-dock", "escrevendo");
    await expect
      .poll(async () => {
        const b = (await campo.boundingBox())!;
        return b.y + b.height < page.viewportSize()!.height - 320;
      })
      .toBe(true);
  });

  test("no tablet a casca não aparece e o menu lateral continua", async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    await page.goto("/agenda");
    await expect(page.locator(".sidenav")).toBeVisible();
    await expect(page.getByTestId("duet-barra")).toBeHidden();
    await expect(page.locator(".duet-topo")).toBeHidden();
    await expect(page.locator(".duet-alca")).toBeHidden();
  });
});

test("conta comum continua com a barra de sempre", async ({ page }) => {
  await page.goto("/agenda");
  await expect(page.locator(".tabbar")).toBeVisible();
  await expect(page.getByTestId("duet-barra")).toHaveCount(0);
});
