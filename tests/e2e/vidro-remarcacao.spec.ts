import { createHmac, randomUUID } from "node:crypto";
import postgres from "postgres";
import { expect, test as base } from "./fixtures";
import { motorSemDesenho } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);

// Conta com a chave do Liquid Glass (ADMIN_USER_IDS em playwright.config.ts)
const GLASS_USER = "e2e-vidro";
test.describe.configure({ mode: "serial" });
// Sem placa de vídeo, o motor de vidro ocupa a página por vários segundos ao compilar
const SLOW = { timeout: 30_000 };
test.beforeEach(() => test.setTimeout(120_000));

const day = (n: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(Date.now() + n * 86_400_000);

test.beforeEach(async ({ context }) => {
  const [cookie] = await context.cookies();
  const old = decodeURIComponent(cookie.value).split(".")[0];
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [{ tenant_id: tid }] = await sql`
    select m.tenant_id from session s join memberships m on m.user_id = s."userId" where s.token = ${old}`;
  // O salão de teste passa a ser da conta com a chave
  await sql`insert into "user" (id, name, email, "emailVerified") values (${GLASS_USER}, 'Vidro', 'vidro@e2e.test', true)
    on conflict (id) do nothing`;
  await sql`delete from memberships where user_id = ${GLASS_USER}`;
  await sql`update memberships set user_id = ${GLASS_USER} where tenant_id = ${tid}`;
  const token = randomUUID().replace(/-/g, "");
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${GLASS_USER})`;
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.addCookies([{ ...cookie, value: encodeURIComponent(`${token}.${sig}`) }]);

  for (let wd = 0; wd < 7; wd++)
    await sql`insert into working_hours (tenant_id, weekday, opens, closes) values (${tid}, ${wd}, '09:00', '18:00')
      on conflict do nothing`;
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'Escova', 60, 9000) returning id`;
  const [{ id: cli }] =
    await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, 'Bia Souza', '+5511900000079') returning id`;
  await sql`insert into appointments
    (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status, reply_at, reminder_sent_at, reschedule_pref_date, reschedule_pref_time)
    values (${tid}, ${cli}, ${svc}, ${`${day(3)}T09:00:00-03:00`}, ${`${day(3)}T10:00:00-03:00`}, 9000, 'reschedule_requested',
      now(), now(), ${day(4)}, '12:00')`;
  await sql.end();
});

test("folha do dia em vidro: cabe na tela e a roleta não fecha a folha", async ({ page, context }) => {
  await motorSemDesenho(context);
  await page.goto(`/agenda?d=${day(3)}`);
  await page.getByRole("button", { name: /Bia Souza/ }).first().click();
  const sheet = page.getByRole("dialog");
  const accept = sheet.getByRole("button", { name: /^Aceitar .* às 12:00$/ });
  await expect(accept).toBeVisible(SLOW);
  // A folha cabe na tela e rola por dentro
  expect((await sheet.boundingBox())!.y).toBeGreaterThan(0);
  await expect(sheet.getByRole("group", { name: "Ações do atendimento" }).getByRole("button")).toHaveText([
    "WhatsApp",
    "Editar",
    "Histórico",
    "Faltou",
    "Cancelar",
  ]);

  await sheet.getByRole("button", { name: "Outro", exact: true }).click();
  const reel = sheet.getByRole("group", { name: "Horário", exact: true });
  await reel.scrollIntoViewIfNeeded();
  const box = (await reel.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2 - 24, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 - 24, box.y + box.height / 2 - 84, { steps: 6 });
  await page.mouse.up();
  await expect(accept).toBeVisible();
});

// Sem o motor (WebGL2 indisponível): cada quadro do vidro custa segundos sem placa de vídeo e o que se testa aqui é o fluxo
test("aceitar o pedido confirma, também em aparelho sem WebGL2", async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === "webgl2" ? null : (get as (...a: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof get;
    if ("OffscreenCanvas" in window) {
      const off = OffscreenCanvas.prototype.getContext;
      OffscreenCanvas.prototype.getContext = function (this: OffscreenCanvas, type: string, ...rest: unknown[]) {
        return type === "webgl2" ? null : (off as (...a: unknown[]) => unknown).call(this, type, ...rest);
      } as typeof off;
    }
  });
  await page.goto(`/agenda?d=${day(3)}`);
  await page.getByRole("button", { name: /Bia Souza/ }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: /^Aceitar .* às 12:00$/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remarcar", exact: true }).click();
  await expect(page.getByText(/^Remarcado para/)).toBeVisible(SLOW);
});

test("Pendências: mesmo desenho e recusar mantém o horário", async ({ page, context }) => {
  await motorSemDesenho(context);
  await page.goto("/pendencias");
  const card = page.getByRole("listitem").filter({ hasText: "Bia Souza" });
  await expect(card.getByRole("button", { name: /^Aceitar .* às 12:00$/ })).toBeVisible(SLOW);
  await expect(card.locator("canvas")).toHaveCount(0);
  await card.getByRole("button", { name: /^Manter .* às 09:00$/ }).click();
  await expect(card).toHaveCount(0, SLOW);
});
