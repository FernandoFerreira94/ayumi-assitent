import { expect, test } from "./fixtures";

test.use({ tourDone: false });

test("primeiro acesso: tour de 2 balões na própria agenda, que dá para pular", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/agenda");
  const card = page.getByRole("dialog");
  await expect(card.getByRole("heading", { name: "Tudo começa aqui" })).toBeVisible();
  await expect(card.getByText("1 de 2")).toBeVisible();
  // Fica onde a pessoa está (não leva para Ajustes) e sempre tem "Pular"
  await expect(page).toHaveURL(/\/agenda/);
  await expect(card.getByRole("button", { name: "Pular" })).toBeVisible();
  await card.getByRole("button", { name: "Próximo" }).click();

  await expect(card.getByRole("heading", { name: "O resto fica em Ajustes" })).toBeVisible();
  await expect(card.getByText(/inclusive conectar o WhatsApp/)).toBeVisible();
  await expect
    .poll(async () => {
      const b = await card.boundingBox();
      return b ? b.y >= 0 && b.y + b.height <= page.viewportSize()!.height : false;
    })
    .toBe(true);
  if (process.env.SHOT_DIR) {
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${process.env.SHOT_DIR}/tour-2.png` });
  }
  // O balão fecha na hora e o finishTour (server action) grava depois: espera gravar antes de recarregar,
  // senão o reload às vezes chega antes e o tour reaparece (instável no CI)
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"]);
  await card.getByRole("button", { name: "Entendi" }).click();
  await expect(card).toBeHidden();
  await saved;

  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("Pular fecha o tour e dá para rever por Ajustes", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/agenda");
  const card = page.getByRole("dialog");
  // O balão fecha antes de o finishTour gravar: sair da página na hora perde a gravação e o tour volta
  const saved = page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"]);
  await card.getByRole("button", { name: "Pular" }).click();
  await expect(card).toBeHidden();
  await saved;

  await page.goto("/ajustes?aba=conta");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  await page.getByRole("button", { name: "Rever o tour do app" }).click();
  await expect(page.getByRole("heading", { name: "Tudo começa aqui" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
});
