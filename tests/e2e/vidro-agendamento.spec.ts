import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { lastCodeSentTo } from "./fake-whatsapp";
import { expect as baseExpect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { perfilCompleto } from "./perfil-salao";
import { motorSemDesenho } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);
// WebGL em software: cada passo demora mais
const expect = baseExpect.configure({ timeout: 30_000 });

// Ajustes > Agendamento online em Liquid Glass (ADMIN_USER_IDS no playwright.config). Uma conta, um teste por vez.
const OWNER = "e2e-vidro-agendamento";
test.describe.configure({ mode: "default" });
test.beforeEach(() => test.slow());

// E2E_SHOTS_DIR: prints da tela real, em 390x844 (2x) no celular e 1280 no computador
const SHOTS = process.env.E2E_SHOTS_DIR;
if (SHOTS) test.use({ deviceScaleFactor: 2 });

let sql: ReturnType<typeof postgres>;
const created: string[] = [];
test.beforeAll(() => {
  sql = postgres(process.env.DATABASE_URL!, { max: 2 });
});
test.afterEach(async () => {
  while (created.length) await sql`delete from tenants where id = ${created.pop()!}`;
});
test.afterAll(async () => {
  await sql.end();
});

test.beforeEach(async ({ page }) => {
  const width = page.viewportSize()?.width ?? 0;
  await page.setViewportSize(width >= 768 ? { width: 1280, height: 900 } : { width: SHOTS ? 390 : 375, height: 844 });
  await page.addInitScript(() =>
    localStorage.setItem("mimo:install-nudge", new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date())),
  );
});

/** Estúdio da conta do vidro, já logada no navegador. */
async function seed(context: BrowserContext, slug: string | null) {
  const p = perfilCompleto("Maria");
  await sql`insert into "user" (id, name, email, "emailVerified") values (${OWNER}, 'Maria', 'vidro-agendamento@e2e.test', true) on conflict (id) do nothing`;
  await sql`delete from tenants where id in (select tenant_id from memberships where user_id = ${OWNER})`;
  const [{ id }] = await sql`insert into tenants (name, owner_name, business_phone, segments, plan, whatsapp_instance, public_slug, public_booking_on)
    values (${`Studio da Maria ${randomUUID().slice(0, 4)}`}, ${p.ownerName}, ${p.businessPhone}, ${p.segments}, 'empresa', ${`e2e-${randomUUID()}`},
      ${slug}, ${!!slug}) returning id`;
  created.push(id);
  await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at, page_tours_seen)
    values (${OWNER}, ${id}, now(), now(), ${PAGE_TOUR_IDS})`;
  await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${id}, 'Unha em gel', 90, 15000)`;
  for (let wd = 0; wd < 7; wd++) await sql`insert into working_hours (tenant_id, weekday, opens, closes) values (${id}, ${wd}, '09:00', '18:00')`;
  const token = randomUUID().replace(/-/g, "");
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${OWNER})`;
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
  return id as string;
}

/** No celular, conteúdo largo alarga o `innerWidth` junto: a medida é contra a largura da tela. */
const noSideScroll = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => Math.max(document.documentElement.scrollWidth, innerWidth)))
    .toBeLessThanOrEqual(page.viewportSize()!.width);

async function shot(page: Page, name: string, fullPage = false) {
  if (!SHOTS) return;
  // Toast fora do caminho e vidro desenhado
  await page.waitForTimeout(6500);
  const size = (page.viewportSize()?.width ?? 0) >= 768 ? "computador" : "celular";
  await page.screenshot({ path: `${SHOTS}/${name}-${size}.png`, fullPage });
}

const card = (page: Page) => page.getByRole("region", { name: "Como você recebe" });

test("cadastra o Pix, liga o sinal e tudo fica depois de recarregar", async ({ page, context }) => {
  await motorSemDesenho(context);
  // Ajustes e link do cliente no mesmo teste, com o WebGL em software
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const slug = `vidro-ag-${randomUUID().slice(0, 6)}`;
  const id = await seed(context, slug);
  await page.goto("/ajustes/agendamento");
  await expect(page.getByRole("heading", { name: "Seu link está no ar" })).toBeVisible();
  await expect(card(page).getByText("Cobrar ao agendar")).toHaveCount(0);
  await page.waitForTimeout(3000);
  await noSideScroll(page);

  // A chave se cadastra em Pagamentos; o voltar traz de volta ao link
  await card(page).getByRole("link", { name: /^Escolher como você recebe/ }).click();
  await expect(page).toHaveURL(/\/pagamentos\?aba=configurar&de=link/);
  await page.getByRole("button", { name: /^Chave Pix/ }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Chave Pix do estabelecimento").fill("maria@studio.com");
  await shot(page, "folha-pix");
  await sheet.getByRole("button", { name: "Salvar pagamentos" }).click();
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: /^Voltar/ }).or(page.getByRole("link", { name: /^Voltar/ })).first().click();
  await expect(page).toHaveURL(/\/ajustes\/agendamento/);
  await expect(card(page).getByRole("link", { name: /^Mudar como você recebe: Meu Pix/ })).toBeVisible();
  await noSideScroll(page);

  await card(page).getByRole("radio", { name: "Sinal de 30%" }).click();
  await expect.poll(async () => (await sql`select public_deposit from tenants where id = ${id}`)[0].public_deposit).toBe(true);
  await page.getByRole("radio", { name: "30 dias" }).click();
  await expect.poll(async () => (await sql`select public_window_days from tenants where id = ${id}`)[0].public_window_days).toBe(30);

  await page.reload();
  await expect(card(page).getByRole("radio", { name: "Sinal de 30%" })).toBeChecked();
  await expect(page.getByRole("radio", { name: "30 dias" })).toBeChecked();
  await expect(card(page).getByRole("link", { name: /^Mudar como você recebe: Meu Pix/ })).toBeVisible();
  await noSideScroll(page);
  await shot(page, "tela", true);
  expect(errors).toEqual([]);

  // O link do cliente, em vidro, cobra o sinal no Pix próprio
  const n = String(Math.floor(Math.random() * 90_000_000) + 10_000_000);
  await context.clearCookies();
  await context.setExtraHTTPHeaders({ "x-forwarded-for": `10.${n.slice(0, 2)}.${n.slice(2, 4)}.${n.slice(4, 6)}` });
  await page.goto(`/s/${slug}`);
  await page.getByRole("button", { name: /Unha em gel/ }).click();
  await page.getByRole("radiogroup", { name: "Dia" }).getByRole("radio").nth(1).click();
  await page.getByRole("radio", { name: "09:00", exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByLabel("Seu WhatsApp").fill(`(11) 9${n.slice(0, 4)}-${n.slice(4, 8)}`);
  await page.getByRole("button", { name: "Enviar código" }).click();
  await expect.poll(() => lastCodeSentTo(`+55119${n}`)).not.toBeNull();
  await page.getByLabel(/Código que chegou/).fill(lastCodeSentTo(`+55119${n}`)!);
  await page.getByLabel("Seu nome").fill("Ana Souza");
  await expect(page.getByRole("radio", { name: /Sinal agora/ })).toBeChecked();
  await page.getByRole("button", { name: "Ir para o pagamento" }).click();
  await expect(page.getByRole("button", { name: "Copiar código Pix" })).toBeVisible();
  await noSideScroll(page);
  await shot(page, "cliente-pix", true);
});

test("primeira vez: endereço sugerido pelo nome; sem o WhatsApp conectado ao vivo o link não liga", async ({ page, context }) => {
  const id = await seed(context, null);
  await page.goto("/ajustes/agendamento");
  await expect(page.getByRole("heading", { name: "Seu link está desligado" })).toBeVisible();
  await expect(page.getByTestId("public-link")).toContainText("studio-da-maria");
  await noSideScroll(page);
  // No teste a instância não existe: a recusa vem do catálogo e a tela volta
  await page.getByRole("button", { name: "Ligar meu link" }).click();
  await expect(page.getByText(/Conecte o WhatsApp para ligar|Não conseguimos falar com o WhatsApp/).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Seu link está desligado" })).toBeVisible();
  expect((await sql`select public_booking_on, public_slug from tenants where id = ${id}`)[0]).toMatchObject({ public_booking_on: false });
});

test("Aprovar em vidro cobra o sinal", async ({ page, context }) => {
  await motorSemDesenho(context);
  const id = await seed(context, `vidro-ap-${randomUUID().slice(0, 6)}`);
  await sql`update tenants set public_needs_ok = true, deposit_mode = 'pix_key', pix_key = 'maria@studio.com', deposit_pct = 30 where id = ${id}`;
  const [svc] = await sql`select id from services where tenant_id = ${id}`;
  const [cli] = await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Ana Souza', '+5511987654322') returning id`;
  const starts = new Date(Date.now() + 2 * 86_400_000);
  starts.setUTCHours(17, 0, 0, 0);
  const [appt] = await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status, booked_via, awaiting_owner)
    values (${id}, ${cli.id}, ${svc.id}, ${starts}, ${new Date(starts.getTime() + 5_400_000)}, 15000, 'pending_confirmation', 'public', true) returning id`;

  await page.goto("/agenda");
  const bell = page.getByRole("dialog", { name: "Notificações" });
  await expect(async () => {
    if (!(await bell.isVisible())) await page.getByRole("button", { name: /^Notificações/ }).click({ timeout: 2000 });
    await expect(bell).toBeVisible({ timeout: 2000 });
  }).toPass();
  await bell.getByRole("button", { name: /Pedido pelo link/ }).click();
  await bell.getByRole("button", { name: "Aprovar", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Ana Souza quer marcar" });
  await sheet.getByRole("radio", { name: "Sinal" }).click();
  await expect(sheet.getByLabel("Valor do sinal em reais")).toHaveValue("R$ 45,00");
  await expect(sheet.getByText(/Recebe na sua chave Pix/)).toBeVisible();
  await noSideScroll(page);
  await shot(page, "aprovar");
  await sheet.getByRole("button", { name: "Aprovar e cobrar" }).click();
  await expect
    .poll(async () => (await sql`select awaiting_owner, deposit_requested_cents from appointments where id = ${appt.id}`)[0])
    .toMatchObject({ awaiting_owner: false, deposit_requested_cents: 4500 });
});
