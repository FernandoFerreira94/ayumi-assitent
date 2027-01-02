import { expect, test } from "@playwright/test";
import { cookieIdioma, entrarComo } from "./idiomas-conta";

const login = async (page: import("@playwright/test").Page, lang: string) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.context().addCookies([{ name: "bubbly_lang", value: lang, url: "http://localhost:3100" }]);
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /Google/ })).toBeVisible();
  return errors;
};

test("o cookie de idioma vale para a página", async ({ page }) => {
  const errors = await login(page, "es");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  expect(errors).toEqual([]);
});

test("cookie inválido abre em português, sem erro", async ({ page }) => {
  const errors = await login(page, "xx");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  expect(errors).toEqual([]);
});

test("conta antiga sem escolha volta para português e não recarrega em laço", async ({ page, context }) => {
  await entrarComo(context, "e2e-idioma-antiga");
  await cookieIdioma(context, "en");
  let cargas = 0;
  page.on("load", () => (cargas += 1));
  await page.goto("/agenda");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await page.waitForTimeout(2000);
  expect(cargas).toBeLessThanOrEqual(2);
});

test("quem entra vê o próprio idioma, não o que outra pessoa deixou no aparelho", async ({ page, context }) => {
  await entrarComo(context, "e2e-idioma-es", { locale: "es" });
  await cookieIdioma(context, "en");
  await page.goto("/agenda");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  expect((await context.cookies()).find((c) => c.name === "bubbly_lang")?.value).toBe("es");
});
