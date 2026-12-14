import postgres from "postgres";
import { expect, test } from "./fixtures";

test("pendências vazia mostra 'Tudo em dia' e a agenda não mostra selo", async ({ page }) => {
  await page.goto("/agenda");
  await expect(page.getByRole("link", { name: /Pendências para resolver/ })).toHaveCount(0);
  await page.goto("/pendencias");
  await expect(page.getByText("Tudo em dia")).toBeVisible();
  await page.getByRole("link", { name: "Voltar" }).click();
  await expect(page).toHaveURL(/\/agenda/);
});

test("pendência mostra o dia, a hora e a etiqueta; com 1 profissional não há blocos", async ({ page, context }) => {
  // O salão do teste é o da sessão do cookie (a fixture cria um por teste)
  const [cookie] = await context.cookies();
  const token = decodeURIComponent(cookie.value).split(".")[0];
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [{ tenant_id: tid }] = await sql`
    select m.tenant_id from session s join memberships m on m.user_id = s."userId" where s.token = ${token}`;
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'Corte', 60, 8000) returning id`;
  const [{ id: cli }] =
    await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, 'Marina Souza', '+5511900000077') returning id`;
  const tomorrow = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(Date.now() + 86_400_000);
  await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
    values (${tid}, ${cli}, ${svc}, ${`${tomorrow}T11:00:00-03:00`}, ${`${tomorrow}T12:00:00-03:00`}, 8000, 'pending_confirmation')`;
  await sql.end();

  await page.goto("/pendencias");
  const card = page.getByRole("listitem").filter({ hasText: "Marina Souza" });
  await expect(card.getByText("Amanhã", { exact: true })).toBeVisible();
  await expect(card.getByText("11:00", { exact: true })).toBeVisible();
  await expect(card.getByText("Confirmar", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("group", { name: "Pendências de qual profissional" })).toHaveCount(0);
});
