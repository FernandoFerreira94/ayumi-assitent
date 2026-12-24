import postgres from "postgres";
import { expect, test } from "./fixtures";
import { entrarComo, nomeUnico } from "./salao";

/** Salão só deste teste, com uma profissional logada, para apagar ou desativar sem mexer no de outro. */
async function profissionalLogada(browser: import("@playwright/test").Browser) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const nome = nomeUnico();
  const [{ id: tid }] = await sql`insert into tenants (name, owner_name, business_phone)
    values ('Salão que fecha', 'Dona', '+5511911112222') returning id`;
  const [{ id: pro }] = await sql`insert into professionals (tenant_id, display_name) values (${tid}, ${nome}) returning id`;
  const ctx = await entrarComo(browser, sql, tid, "professional", pro, nome);
  return { sql, tid, pro, ctx, page: await ctx.newPage() };
}

test("dona excluiu a conta: a profissional vê a saída e cria o próprio estabelecimento", async ({ browser }) => {
  const { sql, tid, ctx, page } = await profissionalLogada(browser);
  // E-mail liberado no playwright.config; numa repetição, sai o login da rodada anterior
  const email = "sem-acesso@e2e.test";
  await sql`delete from "user" where email = ${email}`;
  await sql`update "user" set email = ${email} where id = (select user_id from memberships where tenant_id = ${tid})`;
  await sql`delete from tenants where id = ${tid}`; // o que "Excluir minha conta" da dona faz
  await page.goto("/agenda");
  await expect(page).toHaveURL(/\/sem-acesso$/);
  await expect(page.getByRole("heading", { name: "Você não está em nenhum estabelecimento" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sair da conta" })).toBeVisible();
  await page.getByRole("button", { name: "Criar meu estabelecimento" }).click();
  await expect(page).toHaveURL(/\/primeiro-acesso/);
  await sql.end();
  await ctx.close();
});

test("profissional desativada vê o aviso e consegue sair", async ({ browser }) => {
  const { sql, pro, ctx, page } = await profissionalLogada(browser);
  await sql`update professionals set active = false where id = ${pro}`;
  await page.goto("/sem-acesso");
  await expect(page.getByRole("heading", { name: "Seu acesso foi desativado" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Criar meu estabelecimento" })).toHaveCount(0);
  await page.getByRole("button", { name: "Sair da conta" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await sql.end();
  await ctx.close();
});
