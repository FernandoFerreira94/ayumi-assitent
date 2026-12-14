import { randomUUID } from "node:crypto";
import { devices, type Page } from "@playwright/test";
import postgres, { type Sql } from "postgres";
import { todayStr } from "../../src/lib/dates";
import { expect, test } from "./fixtures";

/**
 * Empresa: o dia em colunas por profissional no desktop e a lista no celular.
 * Com PRINTS_DIR, guarda os prints (1440 e iPhone 15).
 */
const { defaultBrowserType: _desktop, ...desktop } = devices["Desktop Chrome"];
test.use({ ...desktop, viewport: { width: 1440, height: 900 } });

const PEOPLE = [
  ["Bia", "rosa"],
  ["Carla", "verde"],
  ["Duda", "azul"],
  ["Elisa", "mel"],
  ["Fabi", "lilas"],
] as const;

test("3 profissionais: colunas, largura toda e tocar no vazio abre com a profissional da coluna", async ({ page }) => {
  const { sql } = await equipe(page, 2);
  await page.goto(`/calendario?d=${todayStr()}`);
  await expect(page.getByRole("columnheader")).toHaveCount(3);
  const grid = page.locator(".ag-grid");
  expect((await grid.boundingBox())!.width).toBeGreaterThan(1000);
  await print(page, "calendario-1440");

  // Tocar no vazio da coluna da Bia (a segunda), às 14:00
  const box = (await grid.boundingBox())!;
  const col = (box.width - 48) / 3;
  await grid.click({ position: { x: 48 + col * 1.5, y: (14 - 6) * 80 + 10 } });
  await expect(page.getByRole("dialog").getByText("Bia", { exact: false }).first()).toBeVisible();

  await page.goto("/agenda");
  await expect(page.getByRole("columnheader")).toHaveCount(3);
  await print(page, "painel-1440");
  await sql.end();
});

test("2 profissionais: a linha do dia para em 900 px", async ({ page }) => {
  const { sql } = await equipe(page, 1);
  await page.goto(`/calendario?d=${todayStr()}`);
  await expect(page.getByRole("columnheader")).toHaveCount(2);
  expect((await page.locator(".ag-day").boundingBox())!.width).toBeLessThanOrEqual(900);
  await sql.end();
});

test("6 profissionais em 1280: colunas de 220 px, rolagem lateral com a hora à vista", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const { sql } = await equipe(page, 5);
  await page.goto(`/calendario?d=${todayStr()}`);
  await expect(page.getByRole("columnheader")).toHaveCount(6);
  expect((await page.getByRole("columnheader").first().boundingBox())!.width).toBeGreaterThanOrEqual(219);
  const scroller = page.locator(".ag-scroll");
  expect(await scroller.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  const before = (await page.locator(".ag-hours").boundingBox())!.x;
  await scroller.evaluate((el) => el.scrollTo({ left: el.scrollWidth }));
  expect((await page.locator(".ag-hours").boundingBox())!.x).toBeCloseTo(before, 0);
  await print(page, "calendario-6-rolado-1280");
  await sql.end();
});

test.describe("no celular", () => {
  test.use({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });

  test("em Todas, a lista do dia mostra com quem é cada horário, sem colunas", async ({ page }) => {
    const { sql } = await equipe(page, 2);
    await page.goto(`/calendario?d=${todayStr()}`);
    await expect(page.getByRole("button", { name: /Cliente da Bia.*com Bia/ })).toBeVisible();
    await expect(page.getByRole("columnheader")).toHaveCount(0);
    await print(page, "calendario-iphone15");
    await sql.end();
  });
});

/** A dona (profissional padrão do salão) mais `extra` profissionais, com um atendimento hoje para cada. */
async function equipe(page: Page, extra: number) {
  await page.goto("/ajustes");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const tid = await salaoDaSessao(page, sql);
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'Escova', 60, 8000) returning id`;
  const tail = String(Date.now()).slice(-7) + randomUUID().replace(/\D/g, "").slice(0, 1);
  let i = 0;
  for (const [nome, cor] of PEOPLE.slice(0, extra)) {
    i += 1;
    const [{ id: pro }] =
      await sql`insert into professionals (tenant_id, display_name, position, color) values (${tid}, ${nome}, ${i}, ${cor}) returning id`;
    const [{ id: cli }] =
      await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, ${`Cliente da ${nome}`}, ${`+551${i}9${tail}`}) returning id`;
    const ini = `${todayStr()}T${String(8 + i).padStart(2, "0")}:00:00-03:00`;
    await sql`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${tid}, ${cli}, ${svc}, ${pro}, ${ini}, ${ini}::timestamptz + interval '60 minutes', 8000, 'confirmed')`;
  }
  return { sql, tid };
}

async function print(page: Page, nome: string) {
  const dir = process.env.PRINTS_DIR;
  if (!dir) return;
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${dir}/${nome}.png` });
}

/** Salão de quem está logado em `page` (pelo cookie da sessão). */
async function salaoDaSessao(page: Page, sql: Sql) {
  const cookie = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token");
  const token = decodeURIComponent(cookie!.value).split(".")[0]!;
  const [row] = await sql`select m.tenant_id from memberships m join session s on s."userId" = m.user_id where s.token = ${token}`;
  return row!.tenant_id as string;
}
