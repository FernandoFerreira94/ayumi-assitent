import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { expect, test } from "./fixtures";
import { UTILITY_KEYS } from "../../src/features/messaging/templates";

// Salão no WhatsApp oficial semeado direto no banco _test: nenhuma chamada à Meta acontece (nada é enviado)

/** O salão de quem está logado em `page`. */
async function salaoDe(page: import("@playwright/test").Page, sql: ReturnType<typeof postgres>) {
  const cookie = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token");
  const token = decodeURIComponent(cookie!.value).split(".")[0]!;
  const [{ tenant_id }] = await sql`select m.tenant_id from memberships m
    join session s on s."userId" = m.user_id where s.token = ${token}`;
  return tenant_id as string;
}

async function conectaMeta(sql: ReturnType<typeof postgres>, tid: string) {
  await sql`update tenants set whatsapp_provider = 'meta' where id = ${tid}`;
  await sql`insert into whatsapp_meta_accounts (tenant_id, waba_id, phone_number_id, access_token, display_phone, verified_name, quality, connected_at)
    values (${tid}, ${randomUUID()}, ${randomUUID()}, 'x', '+55 11 93333-4444', 'Studio Lia', 'GREEN', now())`;
  for (const key of UTILITY_KEYS)
    await sql`insert into whatsapp_meta_templates (tenant_id, key, status, category) values (${tid}, ${key}, 'APPROVED', 'UTILITY')`;
}

async function cliente(sql: ReturnType<typeof postgres>, tid: string, nome: string, fone: string) {
  const [{ id }] = await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, ${nome}, ${fone}) returning id`;
  return id as string;
}

let sql: ReturnType<typeof postgres>;
test.beforeAll(() => {
  sql = postgres(process.env.DATABASE_URL!, { max: 1 });
});
test.afterAll(async () => {
  await sql.end();
});

test("salão sem o oficial continua com o cartão antigo", async ({ page }) => {
  await page.goto("/ajustes/whatsapp");
  await expect(page.getByRole("heading", { level: 1, name: "WhatsApp" })).toBeVisible();
  await expect(page.getByText("Saúde do número")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Desconectar", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Conectar WhatsApp" })).toHaveCount(0);
});

test("cartão conectado e avisos recusados abrem a folha Ver avisos", async ({ page }) => {
  await page.goto("/ajustes");
  const tid = await salaoDe(page, sql);
  await conectaMeta(sql, tid);
  await page.goto("/ajustes/whatsapp");
  await expect(page.getByText("Conectado", { exact: true })).toBeVisible();
  await expect(page.getByText("+55 11 93333-4444")).toBeVisible();
  await expect(page.getByText("Saúde do número")).toBeVisible();

  await sql`update whatsapp_meta_templates set status = 'REJECTED' where tenant_id = ${tid} and key = ${UTILITY_KEYS[0]!}`;
  await page.reload();
  await page.getByRole("button", { name: "Ver avisos" }).click();
  await expect(page.getByRole("dialog").getByText("Recusado")).toBeVisible();
});

test("conversa fechada manda pelo app; aberta usa o campo normal", async ({ page }) => {
  await page.goto("/ajustes");
  const tid = await salaoDe(page, sql);
  await conectaMeta(sql, tid);
  const tail = String(Date.now()).slice(-7);
  await cliente(sql, tid, "Fernanda Antiga", `+551197${tail}`);
  const aberta = await cliente(sql, tid, "Gabriela Recente", `+551196${tail}`);
  await sql`insert into messages (tenant_id, client_id, direction, kind, body) values (${tid}, ${aberta}, 'in', 'client', 'Oi!')`;

  await page.goto("/clientes");
  await page.getByRole("button", { name: "Conversa com Fernanda Antiga" }).click();
  const fechada = page.getByRole("dialog", { name: "Fernanda Antiga" });
  await expect(fechada.getByText("Envie esta pelo app do WhatsApp")).toBeVisible();
  await expect(fechada.getByText(/Fernanda ainda não escreveu/)).toBeVisible();
  await expect(fechada.getByLabel("Mensagem para Fernanda Antiga")).toHaveCount(0);
  await fechada.getByRole("textbox").fill("Oi, Fernanda!");
  await expect(fechada.getByRole("link", { name: "Abrir no WhatsApp" })).toHaveAttribute(
    "href",
    `https://wa.me/551197${tail}?text=Oi%2C%20Fernanda!`,
  );

  await page.goto("/clientes");
  await page.getByRole("button", { name: "Conversa com Gabriela Recente" }).click();
  const conversa = page.getByRole("dialog", { name: "Gabriela Recente" });
  await expect(conversa.getByLabel("Mensagem para Gabriela Recente")).toBeVisible();
  await expect(conversa.getByText("Envie esta pelo app do WhatsApp")).toHaveCount(0);
});

test("mensagens: texto padrão na edição e custo antes de ligar o aniversário", async ({ page }) => {
  await page.goto("/ajustes");
  const tid = await salaoDe(page, sql);
  await conectaMeta(sql, tid);
  // Aniversariante no mês seguinte ao de hoje (o custo conta o mês que vem)
  const proximo = (Number(new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(5, 7)) % 12) + 1;
  const tail = String(Date.now()).slice(-7);
  const id = await cliente(sql, tid, "Aniversariante", `+551195${tail}`);
  await sql`update clients set birth_month = ${proximo}, birth_day = 10 where id = ${id}`;

  await page.goto("/ajustes/mensagens");
  const sheet = page.getByRole("dialog");
  // O toque pode chegar antes de a página responder
  await expect(async () => {
    if (!(await sheet.isVisible())) await page.getByRole("button", { name: "Editar 1º aviso" }).click({ timeout: 1000 });
    await expect(sheet.getByRole("region", { name: "Texto padrão" })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  await expect(sheet.getByText("Sai quando o cliente falou com você nas últimas 24h.")).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("switch", { name: "Parabéns automático" }).click();
  await expect(page.getByText(/R\$\s0,32 por cliente/)).toBeVisible();
  await expect(page.getByText(/1 aniversariante em/)).toBeVisible();
  await page.getByRole("button", { name: "Deixar desligado" }).click();
});
