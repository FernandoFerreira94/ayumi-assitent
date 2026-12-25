import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import postgres from "postgres";
import { expect, test } from "./fixtures";

const OLD = "Senha-antiga-1";
const NEW = "Senha-nova-2";

async function accountEmail(page: import("@playwright/test").Page) {
  await page.goto("/perfil");
  return page
    .getByRole("region", { name: "Você" })
    .getByText(/@e2e\.test$/)
    .innerText();
}

async function giveCredential(email: string) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`insert into account (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt")
    select ${randomUUID()}, id, 'credential', id, ${await hashPassword(OLD)}, now(), now()
    from "user" where email = ${email}`;
  await sql.end();
}

test("trocar a senha em Meu perfil derruba o outro aparelho e mantém este", async ({ page, playwright, baseURL }) => {
  const email = await accountEmail(page);
  await giveCredential(email);

  // Outro aparelho: entra com a senha, em um contexto próprio
  const other = await playwright.request.newContext({
    baseURL,
    // IP próprio: o limite de login por IP é dividido com os outros specs que entram por senha
    extraHTTPHeaders: { origin: baseURL!, "x-forwarded-for": `10.${Math.floor(Math.random() * 250)}.0.1` },
  });
  expect((await other.post("/api/auth/sign-in/email", { data: { email, password: OLD } })).ok()).toBe(true);

  await page.reload();
  await page.getByRole("button", { name: "Trocar senha" }).click();
  const sheet = page.getByRole("dialog", { name: "Trocar senha" });
  await sheet.getByLabel("Senha atual").fill("Errada-123");
  await sheet.getByLabel("Nova senha").fill(NEW);
  await sheet.getByLabel("Repita a senha").fill(NEW);
  await sheet.getByRole("button", { name: "Trocar senha" }).click();
  await expect(sheet.getByText("A senha atual não confere.")).toBeVisible();

  await sheet.getByLabel("Senha atual").fill(OLD);
  await sheet.getByRole("button", { name: "Trocar senha" }).click();
  await expect(page.getByText("Senha trocada")).toBeVisible();
  await expect(sheet).toBeHidden();

  await page.reload();
  await expect(page).toHaveURL(/\/perfil/);
  expect(await (await other.get("/api/auth/get-session")).json()).toBeNull();
  expect((await other.post("/api/auth/sign-in/email", { data: { email, password: NEW } })).ok()).toBe(true);
  await other.dispose();
});

test("quem não tem senha cria e passa a ver Trocar", async ({ page }) => {
  await page.goto("/perfil");
  await page.getByRole("button", { name: "Criar senha" }).click();
  const sheet = page.getByRole("dialog", { name: "Criar senha" });
  await sheet.getByLabel("Nova senha").fill(NEW);
  await sheet.getByLabel("Repita a senha").fill(NEW);
  await sheet.getByRole("button", { name: "Criar senha" }).click();
  await expect(page.getByRole("button", { name: "Trocar senha" })).toBeVisible();
});
