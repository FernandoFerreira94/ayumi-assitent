import { expect, test } from "@playwright/test";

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
