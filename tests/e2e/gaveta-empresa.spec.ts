import { createHmac, randomUUID } from "node:crypto";
import type { Browser, Page } from "@playwright/test";
import postgres, { type Sql } from "postgres";
import { todayStr } from "../../src/lib/dates";
import { expect, test } from "./fixtures";
import { semPilula } from "./sem-pilula";

/**
 * Gaveta dos Próximos no Empresa (iPhone 15): dona com 2 profissionais, uma cliente para cada no mesmo horário.
 * Em Todas: um bloco por profissional e o aviso "2 atendimentos às HH:MM"; o chip de uma mostra só ela.
 * Com PRINTS_DIR, guarda os prints da prancha (Todas, uma profissional, gerente).
 */
test("Empresa: gaveta com um bloco por profissional, aviso de mesmo horário e chip de uma só", async ({ page, browser }) => {
  // Hoje, daqui a ~2 h, em São Paulo (arredondado a 5 min); perto da meia-noite não sobra "hoje" para testar
  const sp = new Date(Date.now() - 3 * 3600_000);
  const min = sp.getUTCHours() * 60 + sp.getUTCMinutes();
  test.skip(min > 22 * 60 + 30, "perto da meia-noite não há horário de hoje para marcar");
  const inicio = Math.min(Math.ceil((min + 120) / 5) * 5, 23 * 60 + 10);
  const hh = String(Math.floor(inicio / 60)).padStart(2, "0");
  const mm = String(inicio % 60).padStart(2, "0");
  const hora = `${hh}:${mm}`;

  await page.goto("/agenda");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const tid = await salaoDaSessao(page, sql);
  const sufixo = randomUUID().slice(0, 4);
  const bia = `Bia ${sufixo}`;
  const carla = `Carla ${sufixo}`;
  const pro = async (nome: string, pos: number, cor: string) =>
    (await sql`insert into professionals (tenant_id, display_name, position, color) values (${tid}, ${nome}, ${pos}, ${cor}) returning id`)[0]!
      .id as string;
  const pBia = await pro(bia, 1, "rosa");
  const pCarla = await pro(carla, 2, "lav");
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'Escova modelada com hidratação profunda', 60, 8000) returning id`;
  const tail = String(Date.now()).slice(-8);
  const cliente = async (n: string, fone: string) =>
    (await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, ${n}, ${fone}) returning id`)[0]!.id as string;
  const ini = `${todayStr()}T${hora}:00-03:00`;
  const marca = async (cli: string, prof: string) =>
    sql`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${tid}, ${cli}, ${svc}, ${prof}, ${ini}, ${ini}::timestamptz + interval '50 minutes', 8000, 'confirmed')`;
  const ana = await cliente("Ana Costa", "+55119" + tail);
  await marca(ana, pBia);
  // Uma visita concluída: é ela que traz o "já gastou" (a dona vê, a gerente não)
  await sql`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
    values (${tid}, ${ana}, ${svc}, ${pBia}, now() - interval '30 days', now() - interval '30 days' + interval '50 minutes', 8000, 'done')`;
  await marca(await cliente("Lívia Prado", "+55118" + tail), pCarla);

  await page.goto("/agenda");
  // Serviço de nome longo na lista do dia não pode alargar a página: a lingueta sairia da tela
  await expect(page.locator("[data-appointment]").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const box = (await page.locator("[data-appointment]").first().boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
  const gaveta = await abrirGaveta(page, 2);
  await expect(gaveta.getByRole("tab", { name: "Todas · 2" })).toHaveAttribute("aria-selected", "true");
  await expect(gaveta.getByText(`2 atendimentos às ${hora}`)).toBeVisible();
  await expect(gaveta.getByRole("region", { name: `Próximos da ${bia}` })).toContainText("Ana Costa");
  await expect(gaveta.getByRole("region", { name: `Próximos da ${carla}` })).toContainText("Lívia Prado");
  await print(page, "todas");

  await gaveta.getByRole("tab", { name: carla }).click();
  await expect(gaveta.getByRole("tab", { name: carla })).toHaveAttribute("aria-selected", "true");
  await expect(gaveta.getByText("Lívia Prado")).toBeVisible();
  await expect(gaveta.getByText("Ana Costa")).toHaveCount(0);
  await expect(gaveta.getByText(`2 atendimentos às ${hora}`)).toHaveCount(0);
  await print(page, "uma-profissional");
  await gaveta.getByRole("tab", { name: bia }).click();
  await expect(gaveta.getByText(/já gastou/i)).toBeVisible();

  // Gerente: vê todas as profissionais, mas sem o "Já gastou"
  const ctx = await entrarComoGerente(browser, sql, tid);
  const gerente = await ctx.newPage();
  await gerente.goto("/agenda");
  const gGaveta = await abrirGaveta(gerente, 2);
  await expect(gGaveta.getByRole("region", { name: `Próximos da ${bia}` })).toBeVisible();
  await gGaveta.getByRole("tab", { name: bia }).click();
  await expect(gGaveta.getByText("Ana Costa").first()).toBeVisible();
  await expect(gGaveta.getByText(/já gastou/i)).toHaveCount(0);
  await print(gerente, "gerente");
  await ctx.close();
  await sql.end();
});

async function abrirGaveta(page: Page, n: number) {
  const lingueta = page.getByRole("button", { name: `Abrir próximos de hoje (${n})` });
  const gaveta = page.getByRole("dialog", { name: "Próximos de hoje" });
  // Antes da hidratação a lingueta não abre: repete até abrir
  await expect(async () => {
    await lingueta.click({ timeout: 1000 });
    await expect(gaveta).toBeVisible({ timeout: 1000 });
  }).toPass();
  return gaveta;
}

async function print(page: Page, nome: string) {
  const dir = process.env.PRINTS_DIR;
  if (!dir) return;
  // Espera a gaveta terminar de deslizar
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

/** Login de gerente (admin) direto no banco, com a entrada e o tour já vistos, num contexto de iPhone 15. */
async function entrarComoGerente(browser: Browser, sql: Sql, tid: string) {
  const uid = randomUUID();
  const sessao = randomUUID().replace(/-/g, "");
  await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, 'Gerente', ${uid + "@e2e.test"}, true)`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${sessao}, ${uid})`;
  await sql`insert into memberships (user_id, tenant_id, role, tour_done_at, onboarding_done_at)
    values (${uid}, ${tid}, 'admin', now(), now())`;
  const { devices } = await import("@playwright/test");
  const { defaultBrowserType: _ignored, ...iphone } = devices["iPhone 15"];
  const ctx = await browser.newContext(iphone);
  await semPilula(ctx);
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(sessao).digest("base64");
  await ctx.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${sessao}.${sig}`), domain: "localhost", path: "/" },
  ]);
  return ctx;
}
