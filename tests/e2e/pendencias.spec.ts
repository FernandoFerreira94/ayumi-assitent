import postgres from "postgres";
import { expect, test } from "./fixtures";
import { confirmaConferencia } from "./conferencia";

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

test("pediu para remarcar pelo link: o horário pedido já vem selecionado e aceitar confirma", async ({ page, context }) => {
  const [cookie] = await context.cookies();
  const token = decodeURIComponent(cookie.value).split(".")[0];
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [{ tenant_id: tid }] = await sql`
    select m.tenant_id from session s join memberships m on m.user_id = s."userId" where s.token = ${token}`;
  for (let wd = 0; wd < 7; wd++)
    await sql`insert into working_hours (tenant_id, weekday, opens, closes) values (${tid}, ${wd}, '09:00', '18:00')
      on conflict do nothing`;
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'Escova', 60, 9000) returning id`;
  const [{ id: cli }] =
    await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, 'Bia Souza', '+5511900000078') returning id`;
  const day = (n: number) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(Date.now() + n * 86_400_000);
  const [{ id }] = await sql`insert into appointments
    (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status, reply_at, reminder_sent_at, reschedule_pref_date, reschedule_pref_time)
    values (${tid}, ${cli}, ${svc}, ${`${day(3)}T09:00:00-03:00`}, ${`${day(3)}T10:00:00-03:00`}, 9000, 'reschedule_requested',
      now(), now(), ${day(4)}, '12:00') returning id`;

  await page.goto("/pendencias");
  const card = page.getByRole("listitem").filter({ hasText: "Bia Souza" });
  await expect(card.getByText("Pedido pelo cliente")).toBeVisible();
  // "Confirmar" aqui confirmava o dia antigo
  await expect(card.getByRole("button", { name: "Confirmar", exact: true })).toHaveCount(0);
  await expect(card.getByRole("button", { name: /^Manter .* às 09:00$/ })).toBeVisible();
  await card.getByRole("button", { name: /^Aceitar .* às 12:00$/ }).click();
  await confirmaConferencia(page, "Remarcar");
  await expect(page.getByText(/^Remarcado para/)).toBeVisible();
  const [a] = await sql`select status, starts_at from appointments where id = ${id}`;
  await sql.end();
  expect(a.status).toBe("confirmed");
  expect(new Date(a.starts_at).getTime()).toBe(new Date(`${day(4)}T12:00:00-03:00`).getTime());
});
