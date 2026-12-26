import { createHash, randomBytes, randomUUID } from "node:crypto";
import { expect as baseExpect, test as base, type Page } from "@playwright/test";
import postgres from "postgres";
import { lastCodeSentTo } from "./fake-whatsapp";
import { motorSemDesenho } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);
const expect = baseExpect.configure({ timeout: 30_000 });

// Link /s/<nome> em Liquid Glass: ligado só quando o dono do estabelecimento tem a chave (ADMIN_USER_IDS no playwright.config).
const OWNER = "e2e-vidro-link";
// Cada pessoa tem um estabelecimento só (memberships_user_unique): um teste por vez
// WebGL em software no CI: o caminho inteiro leva uns 25 s lá, perto demais do limite de 30 s
test.describe.configure({ mode: "default", timeout: 120_000 });
// WebGL em software no CI: o fluxo inteiro chega perto dos 30 s padrão
test.beforeEach(() => test.slow());
let sql: ReturnType<typeof postgres>;
const created: string[] = [];

test.beforeAll(async () => {
  sql = postgres(process.env.DATABASE_URL!, { max: 2 });
  await sql`insert into "user" (id, name, email, "emailVerified") values (${OWNER}, 'Dona do Vidro', 'vidro-link@e2e.test', true) on conflict (id) do nothing`;
});
test.afterEach(async () => {
  while (created.length) await sql`delete from tenants where id = ${created.pop()!}`;
});
test.afterAll(async () => {
  await sql.end();
});

async function seed(glass = true) {
  const slug = `vidro-${randomUUID().slice(0, 8)}`;
  const [{ id }] = await sql`insert into tenants (name, business_phone, whatsapp_instance, public_slug, public_booking_on, public_waitlist_on)
    values ('Studio Vidro', '+5511987654321', ${`e2e-${slug}`}, ${slug}, true, true) returning id`;
  created.push(id);
  if (glass) await sql`insert into memberships (tenant_id, user_id, role) values (${id}, ${OWNER}, 'owner')`;
  const [svc] = await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${id}, 'Limpeza de pele', 60, 12000) returning id`;
  for (let wd = 0; wd < 7; wd++) await sql`insert into working_hours (tenant_id, weekday, opens, closes) values (${id}, ${wd}, '09:00', '18:00')`;
  return { id: id as string, slug, service: svc.id as string };
}

function watch(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

const shot = async (page: Page, name: string) => {
  if (!process.env.E2E_SHOTS_DIR) return;
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/vidro-${name}.png` });
};
const noSideScroll = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

/** Telefone e IP únicos: o limite de códigos é por telefone e por IP, por hora. */
async function identify(page: Page) {
  const n = String(Math.floor(Math.random() * 90_000_000) + 10_000_000);
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.${n.slice(0, 2)}.${n.slice(2, 4)}.${n.slice(4, 6)}` });
  return { masked: `(11) 9${n.slice(0, 4)}-${n.slice(4, 8)}`, e164: `+55119${n}` };
}

/** Celular lembrado: a linha no banco (só o hash) e o cookie do link. */
async function remember(page: Page, id: string, slug: string, phone: string) {
  const token = randomBytes(32).toString("base64url");
  await sql`insert into public_booking_devices (tenant_id, phone_e164, token_hash, expires_at)
    values (${id}, ${phone}, ${createHash("sha256").update(`ticket:${token}`).digest("hex")}, now() + interval '30 days')`;
  await page.context().addCookies([{ name: `bb_s_${slug}`, value: token, domain: "localhost", path: `/s/${slug}` }]);
}

/** Serviço, amanhã às 09:00, telefone, código errado e certo, nome e Agendar. */
async function bookWithGlass(page: Page, slug: string, name = "") {
  const phone = await identify(page);
  await page.goto(`/s/${slug}`);
  const steps = page.getByRole("list", { name: "Etapas do agendamento" });
  await expect(steps.locator('[aria-current="step"]')).toContainText("Serviço");
  if (name) await shot(page, `${name}-1-servico`);
  await page.getByRole("button", { name: /Limpeza de pele/ }).click();
  await expect(steps.locator('[aria-current="step"]')).toContainText("Horário");
  await page.getByRole("radiogroup", { name: "Dia" }).getByRole("radio").nth(1).click();
  const hour = page.getByRole("radio", { name: "09:00", exact: true });
  await hour.click();
  await expect(hour).toBeChecked();
  await noSideScroll(page);
  if (name) await shot(page, `${name}-2-horario`);
  await page.getByRole("button", { name: "Continuar" }).click();

  await page.getByLabel("Seu WhatsApp").fill(phone.masked);
  await page.getByRole("button", { name: "Enviar código" }).click();
  const code = page.getByLabel(/Código que chegou/);
  await expect(code).toBeVisible();
  await expect.poll(() => lastCodeSentTo(phone.e164)).not.toBeNull();
  const right = lastCodeSentTo(phone.e164)!;
  // O último número já confere, sem tocar em Confirmar; errado, avisa e limpa
  await code.fill(right === "111111" ? "222222" : "111111");
  await expect(page.getByText(/Código incorreto/)).toBeVisible();
  await expect(code).toHaveValue("");
  await noSideScroll(page);
  if (name) await shot(page, `${name}-3-codigo`);
  await code.fill(right);
  await page.getByLabel("Seu nome").fill("Bia Souza");
  if (name) await shot(page, `${name}-4-confirmar`);
  await page.getByRole("button", { name: "Agendar" }).click();
  await expect(page.getByRole("heading", { name: "Agendamento confirmado" })).toBeVisible();
  if (name) await shot(page, `${name}-5-pronto`);
}

const booked = async (id: string) => (await sql`select status from appointments where tenant_id = ${id}`).map((r) => r.status);

test("agenda do começo ao fim no vidro", async ({ page }) => {
  const errors = watch(page);
  const { id, slug } = await seed();
  await bookWithGlass(page, slug, "393");
  expect(await booked(id)).toEqual(["confirmed"]);
  expect(errors).toEqual([]);
});

test("tela estreita (360 px): agenda sem nada passar da largura", async ({ page, context }) => {
  await motorSemDesenho(context);
  await page.setViewportSize({ width: 360, height: 740 });
  const { id, slug } = await seed();
  await bookWithGlass(page, slug, "360");
  expect(await booked(id)).toEqual(["confirmed"]);
});

test("sem WebGL2 e com movimento reduzido também agenda", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : (get as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof get;
  });
  const errors = watch(page);
  const { id, slug } = await seed();
  await bookWithGlass(page, slug, "sem-webgl");
  expect(await booked(id)).toEqual(["confirmed"]);
  expect(errors).toEqual([]);
});

test("quem volta remarca pelas ações em vidro", async ({ page, context }) => {
  await motorSemDesenho(context);
  const { id, slug, service } = await seed();
  const phone = await identify(page);
  const [cli] = await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Bia Souza', ${phone.e164}) returning id`;
  const start = new Date(Math.ceil((Date.now() + 3 * 86_400_000) / 86_400_000) * 86_400_000 + 13 * 3_600_000);
  const [appt] = await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
    values (${id}, ${cli.id}, ${service}, ${start}, ${new Date(start.getTime() + 3_600_000)}, 12000, 'confirmed') returning id`;
  await remember(page, id, slug, phone.e164);
  await page.goto(`/s/${slug}`);
  await expect(page.getByRole("heading", { name: "Olá, Bia" })).toBeVisible();
  await shot(page, "acoes");
  await page.getByRole("button", { name: "Remarcar", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Remarcar", exact: true });
  await sheet.getByRole("radiogroup", { name: "Dia" }).getByRole("radio").nth(1).click();
  await sheet.getByRole("radio", { name: "09:30", exact: true }).click();
  await shot(page, "remarcar");
  await sheet.getByRole("button", { name: /^Remarcar para/ }).click();
  await expect(page.getByRole("status").getByText("Pronto, seu horário foi remarcado.")).toBeVisible();
  const [row] = await sql`select starts_at from appointments where id = ${appt.id}`;
  expect(row.starts_at.getTime()).not.toBe(start.getTime());
});

test("quem volta dá a nota da última visita, uma vez", async ({ page, context }) => {
  await motorSemDesenho(context);
  const { id, slug, service } = await seed();
  const phone = await identify(page);
  const [cli] = await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Bia Souza', ${phone.e164}) returning id`;
  await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
    values (${id}, ${cli.id}, ${service}, now() - interval '2 days', now() - interval '47 hours', 12000, 'done')`;
  await remember(page, id, slug, phone.e164);
  await page.goto(`/s/${slug}`);
  const stars = page.getByRole("radiogroup", { name: "Como foi o atendimento?" });
  await stars.getByRole("radio", { name: "4 de 5" }).click();
  await expect(page.getByText("Obrigado pela nota!")).toBeVisible();
  await shot(page, "nota");
  await expect.poll(async () => (await sql`select stars from appointment_ratings where tenant_id = ${id}`).map((r) => r.stars)).toEqual([4]);
  await page.reload();
  await expect(page.getByText("Suas visitas")).toBeVisible();
  await expect(stars).toHaveCount(0);
});

test("link de outro estabelecimento segue no tema atual e não baixa o motor", async ({ page }) => {
  const { slug } = await seed(false);
  const scripts: string[] = [];
  page.on("response", async (r) => {
    if (r.url().endsWith(".js")) scripts.push(await r.text().catch(() => ""));
  });
  await page.goto(`/s/${slug}`);
  await page.getByRole("button", { name: /Limpeza de pele/ }).click();
  await expect(page.getByRole("group", { name: "Horários livres" })).toBeVisible();
  await expect(page.locator("[data-glass-host], canvas")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Etapas do agendamento" })).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  expect(scripts.length).toBeGreaterThan(0);
  expect(scripts.filter((s) => s.includes("gl_Position"))).toHaveLength(0);
});
