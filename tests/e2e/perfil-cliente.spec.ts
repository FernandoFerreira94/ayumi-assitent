import { createHash, randomBytes } from "node:crypto";
import postgres from "postgres";
import { expect, test } from "@playwright/test";

// Página pública /c/<token>: sem login (o token é a credencial). Semeia estabelecimento, cliente e link direto no banco.
async function seed(expiresInDays: number) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const token = randomBytes(32).toString("base64url");
  const [{ id: tid }] = await sql`insert into tenants (name) values ('Estúdio Perfil') returning id`;
  const [{ id: cid }] = await sql`insert into clients (tenant_id,name,phone_e164) values (${tid},'Ana Souza','+5511966000001') returning id`;
  await sql`insert into client_profile_links (tenant_id, client_id, token_hash, expires_at)
    values (${tid}, ${cid}, ${createHash("sha256").update(token).digest("hex")}, now() + ${expiresInDays} * interval '1 day')`;
  await sql.end();
  return { token, tid, cid };
}

async function birthdayOf(cid: string) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [c] = await sql`select birth_day, birth_month from clients where id = ${cid}`;
  await sql.end();
  return c;
}

test("abre o link, salva 05/03 e vê Pronto!", async ({ page }) => {
  const { token, cid } = await seed(60);
  await page.goto(`/c/${token}`);
  await expect(page.getByLabel("Seu nome")).toHaveValue("Ana Souza");
  await page.getByLabel("Aniversário (dia e mês)").fill("0503");
  await expect(page.getByLabel("Aniversário (dia e mês)")).toHaveValue("05/03");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Pronto!")).toBeVisible();
  expect(await birthdayOf(cid)).toMatchObject({ birth_day: 5, birth_month: 3 });
});

test("aniversário inválido mostra erro e link vencido avisa", async ({ page }) => {
  const ok = await seed(60);
  await page.goto(`/c/${ok.token}`);
  await page.getByLabel("Aniversário (dia e mês)").fill("3102");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Data inválida" })).toBeVisible();

  const old = await seed(-1);
  await page.goto(`/c/${old.token}`);
  await expect(page.getByTestId("profile-expired")).toBeVisible();
});
