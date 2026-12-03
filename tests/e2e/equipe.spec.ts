import { createHmac, randomUUID } from "node:crypto";
import postgres from "postgres";
import { todayStr } from "../../src/lib/dates";
import { expect, test } from "./fixtures";

test("dona adiciona profissional, gera o convite e desativa", async ({ page }) => {
  await page.goto("/ajustes");
  await page.getByRole("link", { name: /Equipe/ }).click();
  await expect(page.getByRole("heading", { name: "Equipe" })).toBeVisible();

  await page.getByRole("button", { name: "Adicionar profissional" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: "Nome" }).fill("Bia Souza");
  await sheet.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(page.getByText("Profissional adicionada")).toBeVisible();

  const row = page.getByRole("button", { name: /Bia Souza/ });
  await expect(row).toContainText("Sem acesso ao app");
  await row.click();
  await sheet.getByRole("button", { name: "Convidar para o app" }).click();
  await expect(sheet.getByText(/\/convite\//)).toBeVisible();
  await expect(sheet.getByRole("link", { name: "Mandar pelo WhatsApp" })).toBeVisible();

  await sheet.getByRole("button", { name: "Desativar profissional" }).click();
  await expect(page.getByText("Bia Souza desativada")).toBeVisible();
});

test("convite que não existe mostra o erro sem vazar nada", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`/convite/${"a".repeat(43)}`);
  // filter: o anunciador de rota do Next também é um role="alert"
  await expect(page.getByRole("alert").filter({ hasText: "convite não é válido" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toHaveCount(0);
  await ctx.close();
});

test("dona convida, a profissional entra e vê só a própria agenda", async ({ page, browser }) => {
  const nome = `Bia ${Date.now()}`;
  // Dona: adiciona a profissional e gera o convite
  await page.goto("/ajustes/equipe");
  await page.getByRole("button", { name: "Adicionar profissional" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("textbox", { name: "Nome" }).fill(nome);
  await sheet.getByRole("button", { name: "Adicionar", exact: true }).click();
  await expect(page.getByText("Profissional adicionada")).toBeVisible();
  await page.getByRole("button", { name: new RegExp(nome) }).click();
  await sheet.getByRole("button", { name: "Convidar para o app" }).click();
  const link = (await sheet.getByText(/\/convite\//).textContent()) ?? "";
  const token = link.match(/\/convite\/([\w-]+)/)?.[1];
  expect(token).toBeTruthy();

  // Um atendimento de hoje para cada uma (a dona fica com a profissional padrão do salão)
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [{ tenant_id: tid, id: bia }] = await sql`select tenant_id, id from professionals where display_name = ${nome}`;
  const [{ id: dona }] = await sql`select default_professional_id(${tid}) as id`;
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'Corte', 60, 8000) returning id`;
  const tail = String(Date.now()).slice(-8);
  const cliente = async (n: string, fone: string) =>
    (await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, ${n}, ${fone}) returning id`)[0]!.id;
  const cDona = await cliente("Cliente da Dona", "+55119" + tail);
  const cBia = await cliente("Cliente da Bia", "+55118" + tail);
  const hoje = todayStr();
  const marca = (cli: string, prof: string, h: string) =>
    sql`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${tid}, ${cli}, ${svc}, ${prof}, ${`${hoje}T${h}:00:00-03:00`}, ${`${hoje}T${h}:50:00-03:00`}, 8000, 'confirmed')`;
  await marca(cDona, dona, "10");
  await marca(cBia, bia, "11");

  // Profissional: conta nova, logada, abre o convite e confirma
  const uid = randomUUID();
  const sessao = randomUUID().replace(/-/g, "");
  await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, ${nome}, ${uid + "@e2e.test"}, true)`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${sessao}, ${uid})`;
  const ctx = await browser.newContext();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(sessao).digest("base64");
  await ctx.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${sessao}.${sig}`), domain: "localhost", path: "/" },
  ]);
  const pro = await ctx.newPage();
  await pro.goto(`/convite/${token}`);
  await expect(pro.getByText("Entrar na equipe de Estúdio E2E?")).toBeVisible();
  await pro.getByRole("button", { name: "Entrar na equipe" }).click();
  await pro.waitForURL(/\/agenda/);
  // O tour da primeira vez fica de fora deste teste
  await sql`update memberships set tour_done_at = now() where user_id = ${uid}`;
  await sql.end();

  // Só a agenda dela: a cliente dela aparece, a da dona não; sem filtro "Todas" e sem Financeiro
  await pro.goto("/agenda");
  await expect(pro.getByText("Cliente da Bia").first()).toBeVisible();
  await expect(pro.getByText("Cliente da Dona")).toHaveCount(0);
  await expect(pro.getByRole("button", { name: "Todas" })).toHaveCount(0);
  await pro.goto("/financeiro");
  await expect(pro).not.toHaveURL(/\/financeiro/);

  // A dona continua vendo o salão todo
  await page.goto("/agenda");
  await expect(page.getByText("Cliente da Dona").first()).toBeVisible();
  await expect(page.getByText("Cliente da Bia").first()).toBeVisible();
  await ctx.close();
});
