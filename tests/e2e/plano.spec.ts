import { expect, test } from "./fixtures";

// O CI roda sem BILLING_ENABLED: a seção Plano não existe para ninguém
test.describe("Plano com a cobrança desligada (padrão)", () => {
  test("a lista de Ajustes não tem a linha Plano", async ({ page }) => {
    await page.goto("/ajustes?aba=conta");
    await expect(page.getByRole("heading", { level: 1, name: "Ajustes" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Plano/ })).toHaveCount(0);
  });

  test("Meu plano abre pelo menu mesmo desligada e mostra o plano da conta", async ({ page }) => {
    await page.goto("/ajustes/plano");
    await expect(page.getByRole("heading", { level: 1, name: "Meu plano" })).toBeVisible();
    await expect(page.getByText("Grátis até 31/12").first()).toBeVisible();
  });
});

// Só consulta e Conta encerrada também são atrás da chave: com a cobrança desligada nenhuma tela nova age
test.describe("Pós-cancelamento com a cobrança desligada (padrão)", () => {
  test("/conta-encerrada mostra a tela de não encontrado", async ({ page }) => {
    // Fica fora do layout do app (sem barra de navegação); o que vale é a tela de "não encontrado"
    await page.goto("/conta-encerrada");
    await expect(page.getByText("Não encontramos isto")).toBeVisible();
  });

  test("a faixa de só consulta não aparece na agenda", async ({ page }) => {
    await page.goto("/agenda");
    await expect(page.getByText(/Conta só para consulta/)).toHaveCount(0);
  });
});
