import postgres from "postgres";
import { expect, test } from "./fixtures";
import { entrarComo, salaoComBia } from "./salao";

test("cadastra, edita e remove serviço com desfazer", async ({ page }) => {
  await page.goto("/servicos");
  await expect(page.getByRole("heading", { name: "Serviços" })).toBeVisible();
  await expect(page.getByText("Nenhum serviço cadastrado")).toBeVisible();

  await page.getByRole("button", { name: "Criar serviço" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: "Nome", exact: true }).fill("Manicure");
  await sheet.getByRole("textbox", { name: /Preço/ }).fill("40,00");
  await sheet.getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
  const item = page.locator("main li").filter({ hasText: "Manicure" });
  await expect(item).toContainText("1h");
  await expect(item).toContainText("R$ 40,00");

  // Tocar na linha abre a edição com os valores atuais
  const row = page.getByRole("button", { name: /^Manicure/ });
  await row.click();
  await expect(page.getByRole("heading", { name: "Editar serviço" })).toBeVisible();
  await expect(sheet.getByRole("textbox", { name: "Nome", exact: true })).toHaveValue("Manicure");
  await sheet.getByRole("button", { name: "Diminuir 15 minutos" }).click();
  await sheet.getByRole("textbox", { name: /Preço/ }).fill("55,00");
  await sheet.getByRole("button", { name: "15 dias" }).click();
  await sheet.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText("Salvo", { exact: true })).toBeVisible();
  await expect(item).toContainText("45 min");
  await expect(item).toContainText("R$ 55,00");
  await expect(item).toContainText("volta em ~15 dias");

  // Retorno "Outro": valor livre; reabrir mostra o número
  await row.click();
  await sheet.getByRole("button", { name: "Outro" }).click();
  await sheet.getByRole("spinbutton", { name: "Dias até o retorno" }).fill("25");
  await sheet.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(item).toContainText("volta em ~25 dias");
  await row.click();
  await expect(sheet.getByRole("spinbutton", { name: "Dias até o retorno" })).toHaveValue("25");
  await sheet.getByRole("button", { name: "Sem retorno" }).click();
  await sheet.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(item).not.toContainText("volta em");

  // Excluir pede um segundo toque
  await row.click();
  await sheet.getByRole("button", { name: "Excluir" }).click();
  await sheet.getByRole("button", { name: "Toque de novo para excluir" }).click();
  await expect(page.getByText("Manicure excluído")).toBeVisible();
  await expect(item).toHaveCount(0);
  await page.getByRole("button", { name: "Desfazer" }).click();
  await expect(item).toContainText("45 min");
});

test("quem aluga cria o serviço em Meus serviços e a dona só vê", async ({ page, browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { tid, bia, nome } = await salaoComBia(page, sql, "19");
  await sql`update professionals set bond = 'rent' where id = ${bia}`;
  const ctx = await entrarComo(browser, sql, tid, "professional", bia, nome);
  await sql.end();

  const pro = await ctx.newPage();
  await pro.goto("/meus-servicos");
  await expect(pro.getByText("Você aluga o espaço.")).toBeVisible();
  await pro.getByRole("button", { name: "Criar serviço" }).first().click();
  const sheet = pro.getByRole("dialog");
  await sheet.getByRole("textbox", { name: "Nome" }).fill("Pedicure");
  await sheet.getByRole("textbox", { name: "Preço" }).fill("5000");
  await sheet.getByRole("button", { name: "Criar serviço" }).click();
  await expect(pro.getByRole("button", { name: "Editar Pedicure" })).toBeVisible();

  await page.goto("/servicos");
  await expect(page.getByText(`Da ${nome} · aluguel`)).toBeVisible();
  await expect(page.getByText("Pedicure")).toBeVisible();
  await expect(page.getByRole("button", { name: "Editar Pedicure" })).toHaveCount(0);
  await ctx.close();
});
