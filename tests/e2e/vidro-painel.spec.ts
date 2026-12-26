import AxeBuilder from "@axe-core/playwright";
import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { addDays, todayStr } from "../../src/lib/dates";
import { expect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { perfilCompleto } from "./perfil-salao";
import { semWebGL2 } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);

// Conta com a chave do vidro só deste arquivo (ADMIN_USER_IDS em playwright.config.ts)
const CONTA = "e2e-vidro-painel";
test.describe.configure({ mode: "serial" });

/** Estúdio novo com atendimentos hoje e o teste grátis no fim. */
async function painelEmVidro(context: BrowserContext) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const token = randomUUID().replace(/-/g, "");
  await sql`delete from tenants where id in (select tenant_id from memberships where user_id = ${CONTA})`;
  await sql`insert into "user" (id, name, email, "emailVerified")
    values (${CONTA}, 'Dono', ${`${CONTA}@e2e.test`}, true) on conflict (id) do nothing`;
  const p = perfilCompleto("Dono");
  const [{ id }] = await sql`insert into tenants (name, owner_name, business_phone, segments, plan, billing_test, trial_ends_at, monthly_goal_cents)
    values ('Estúdio Painel', ${p.ownerName}, ${p.businessPhone}, ${p.segments}, 'individual', true, now() + interval '30 hours', 500000) returning id`;
  await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at, page_tours_seen)
    values (${CONTA}, ${id}, now(), now(), ${PAGE_TOUR_IDS})`;
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${id}, 'Escova', 60, 8000) returning id`;
  const [{ id: cli }] =
    await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Maria Souza', '+5511900000071') returning id`;
  for (const [hora, status] of [["09:00", "done"], ["11:00", "confirmed"], ["15:00", "confirmed"]]) {
    const inicio = `${todayStr()}T${hora}:00-03:00`;
    await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
      values (${id}, ${cli}, ${svc}, ${inicio}::timestamptz, ${inicio}::timestamptz + interval '1 hour', 8000, ${status})`;
  }
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${CONTA})`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
}

const dias = (page: Page) => page.getByRole("navigation", { name: "Dias da semana" });
const semRolagemLateral = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test("a semana abre no mês, o dia escolhido abre a agenda e Hoje volta", async ({ page, context }) => {
  await semWebGL2(context);
  await painelEmVidro(context);
  await page.goto("/agenda");
  await expect(dias(page).getByRole("link", { name: /\(hoje\)/ })).toHaveAttribute("aria-current", "date");

  await page.getByRole("button", { name: "Próxima semana" }).click();
  await expect(page).toHaveURL(new RegExp(`d=${addDays(todayStr(), 7)}`));

  await page.getByRole("button", { name: "Mostrar o mês" }).click();
  await dias(page).getByRole("button", { name: "Próximo mês" }).click();
  // Mês seguinte ao do dia escolhido, sempre no dia 1º (uma semana adiante também pode cair num dia 1º)
  const [ano, mes] = addDays(todayStr(), 7).split("-").map(Number);
  const seguinte = mes === 12 ? `${ano + 1}-01-01` : `${ano}-${String(mes + 1).padStart(2, "0")}-01`;
  await expect(page).toHaveURL(new RegExp(`d=${seguinte}`));
  // Trocar de dia não fecha o mês
  await expect(page.getByRole("button", { name: "Mostrar a semana" })).toBeVisible();
  await page.getByRole("button", { name: "Mostrar a semana" }).click();
  await expect(dias(page).locator(".dias-mes")).toHaveCount(0);

  await page.getByRole("link", { name: "Hoje", exact: true }).click();
  await expect(page).toHaveURL(/\/agenda$/);
  await expect(dias(page).locator('[aria-current="date"]')).toHaveAttribute("data-today", "true");
  await expect(dias(page).locator('[aria-current="date"]')).toBeInViewport();
  await semRolagemLateral(page);
});

test("resposta no meio da rolagem: a faixa para certinho na semana, sem ficar entre duas", async ({ page, context }) => {
  await semWebGL2(context);
  await painelEmVidro(context);
  await page.goto("/agenda");
  await expect(dias(page).getByRole("link", { name: /\(hoje\)/ })).toBeInViewport();
  // Atraso perto do meio da animação das setas
  await page.route("**/agenda*", async (r) => {
    await new Promise((ok) => setTimeout(ok, 100));
    await r.continue();
  });
  // A posição errada era a final: só vale a distância depois de a faixa ficar meio segundo parada
  const fora = () =>
    page.locator(".dias-vidro .wk-scroll").evaluate(async (el) => {
      let antes = NaN;
      for (let iguais = 0; iguais < 5; ) {
        await new Promise((ok) => setTimeout(ok, 100));
        iguais = el.scrollLeft === antes ? iguais + 1 : 0;
        antes = el.scrollLeft;
      }
      const i = [...el.children].findIndex((w) => w.querySelector('[aria-current="date"]'));
      return Math.round(Math.abs(el.scrollLeft - i * el.clientWidth));
    });
  for (let vez = 0; vez < 2; vez++) {
    await page.getByRole("button", { name: "Próxima semana" }).click();
    await expect(page).toHaveURL(new RegExp(`d=${addDays(todayStr(), 7)}`));
    expect(await fora()).toBeLessThanOrEqual(1);
    await page.getByRole("link", { name: "Hoje", exact: true }).click();
    await expect(page).toHaveURL(/\/agenda$/);
    expect(await fora()).toBeLessThanOrEqual(1);
  }
});

test("ao rolar, a faixa do teste e os ganhos ficam no topo, um abaixo do outro", async ({ page, context }) => {
  await semWebGL2(context);
  await painelEmVidro(context);
  await page.goto("/agenda");
  const faixa = page.locator(".faixa-vidro");
  const ganhos = page.getByRole("region", { name: "Ganhos de hoje" });
  await expect(faixa.getByRole("link", { name: "Assinar" })).toBeVisible();
  await expect(ganhos).toHaveAttribute("data-glass-host", "");
  await page.evaluate(() => window.scrollTo(0, 900));
  await expect(faixa).toBeInViewport({ ratio: 1 });
  if ((page.viewportSize()?.width ?? 0) < 768) {
    await expect(ganhos).toBeInViewport({ ratio: 1 });
    // Sem a Bolha ao lado, o cartão usa a largura toda
    await expect.poll(async () => (await ganhos.boundingBox())!.x).toBeLessThan(20);
    const [a, b] = [(await faixa.boundingBox())!, (await ganhos.boundingBox())!];
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
  }
  await semRolagemLateral(page);
});

test("sem internet, a faixa flutua com a Bolha", async ({ page, context }) => {
  await semWebGL2(context);
  await painelEmVidro(context);
  await page.goto("/agenda");
  await expect(page.locator(".faixa-vidro")).toHaveCount(1);
  await context.setOffline(true);
  await expect(page.getByText("Você está sem internet")).toBeInViewport();
  await context.setOffline(false);
  await expect(page.getByText("Você está sem internet")).toHaveCount(0);
});

test("no computador, a dica aparece ao parar o mouse", async ({ page, context }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 768, "dica é só para mouse");
  await semWebGL2(context);
  await painelEmVidro(context);
  await page.goto("/agenda");
  await expect(page.locator(".faixa-vidro")).toBeVisible();
  for (const nome of ["Buscar no Bubbly", "Notificações"]) {
    // A dica é baixada depois da tela: o mouse que já estava parado no botão só conta quando volta a entrar nele
    await expect(async () => {
      await page.mouse.move(400, 500);
      await page.locator("main > header").getByRole("button", { name: nome }).hover();
      await expect(page.getByRole("tooltip")).toBeInViewport({ ratio: 1, timeout: 1500 });
    }).toPass();
    await semRolagemLateral(page);
    await page.mouse.move(400, 500);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  }
});

test("com o motor ligado, os cartões viram vidro e passam na acessibilidade", async ({ page, context }) => {
  test.slow(); // WebGL em software no CI
  await painelEmVidro(context);
  await page.goto("/agenda");
  await expect(page.locator(".dias-vidro[data-glass-ready]")).toBeVisible({ timeout: 60_000 });
  const { violations } = await new AxeBuilder({ page }).include([".dias-vidro"]).include([".faixa-lugar"]).include([".topo-ganhos"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0].target}`)).toEqual([]);
});
