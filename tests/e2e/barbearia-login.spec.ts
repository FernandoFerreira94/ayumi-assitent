import { expect, test } from "@playwright/test";
import { passStoreGate } from "./store-gate";

test.beforeEach(({ page }) => passStoreGate(page));

// Aparelho de barbearia: vindo do site com ?seg=barbearia, o login e o ícone de instalação são do Topete e ficam lembrados
test("login de barbearia mostra o Topete e lembra no aparelho", async ({ page, context }) => {
  await page.goto("/login?seg=barbearia");
  await expect(page.locator("main[data-mascot]")).toHaveAttribute("data-mascot", "topete");
  const seg = (await context.cookies()).find((c) => c.name === "bubbly_seg");
  expect(seg?.value).toBe("barbearia");

  // Voltou outro dia, sem o ?seg: continua o Topete, com o manifesto e o ícone dele
  await page.goto("/login");
  await expect(page.locator("main[data-mascot]")).toHaveAttribute("data-mascot", "topete");
  // O Next pode repetir os links do <head> no streaming: todos apontam para o Topete
  await expect
    .poll(() => page.locator('link[rel="manifest"]').evaluateAll((ls) => ls.map((l) => l.getAttribute("href"))))
    .toEqual(expect.arrayContaining(["/manifest-barbearia.webmanifest"]));
  await expect
    .poll(() =>
      page
        .locator('link[rel="manifest"], link[rel="apple-touch-icon"]')
        .evaluateAll((ls) => ls.every((l) => /barbearia|topete/.test(l.getAttribute("href") ?? ""))),
    )
    .toBe(true);

  // Mesmo no endereço padrão o aparelho recebe o manifesto e o ícone do Topete
  const man = await page.request.get("/manifest.webmanifest");
  expect(JSON.stringify((await man.json()).icons)).toContain("icon-topete");
  const apple = await (await page.request.get("/apple-icon.png")).body();
  expect(apple.equals(await (await page.request.get("/icons/apple-icon-topete.png")).body())).toBe(true);

  // Salão de beleza volta para a Bolha
  await page.goto("/login?seg=salao");
  await expect(page.locator("main[data-mascot]")).toHaveAttribute("data-mascot", "bolha");
  const salao = await page.request.get("/manifest.webmanifest");
  expect(JSON.stringify((await salao.json()).icons)).not.toContain("icon-topete");
});

test("manifesto e ícones do Topete estão publicados", async ({ request }) => {
  const res = await request.get("/manifest-barbearia.webmanifest");
  expect(res.ok()).toBe(true);
  const m = await res.json();
  for (const icon of m.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  expect((await request.get("/icons/apple-icon-topete.png")).ok()).toBe(true);
});
