import AxeBuilder from "@axe-core/playwright";
import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { expect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { perfilCompleto } from "./perfil-salao";
import { umPorVez } from "./vidro-vez";
import { todayStr } from "../../src/lib/dates";

const test = base.extend(umPorVez);

// O servidor de teste sobe com ADMIN_USER_IDS=e2e-admin: é a única conta com o vidro
const ADMIN = "e2e-admin";
test.describe.configure({ mode: "serial" });

async function comoAdmin(context: BrowserContext) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const token = randomUUID().replace(/-/g, "");
  // Celular e computador rodam juntos na mesma conta: um de cada vez ao criá-la (solta ao fechar a conexão)
  await sql`select pg_advisory_lock(hashtext(${ADMIN}))`;
  await sql`insert into "user" (id, name, email, "emailVerified")
            values (${ADMIN}, 'Dono', 'dono@e2e.test', true) on conflict (id) do nothing`;
  const [tem] = await sql`select 1 from memberships where user_id = ${ADMIN}`;
  if (!tem) {
    const p = perfilCompleto("Dono");
    const [{ id }] = await sql`insert into tenants (name, owner_name, business_phone, segments, plan)
      values ('Estúdio Vidro', ${p.ownerName}, ${p.businessPhone}, ${p.segments}, 'empresa') returning id`;
    await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at, page_tours_seen)
      values (${ADMIN}, ${id}, now(), now(), ${PAGE_TOUR_IDS})`;
  }
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${ADMIN})`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
}

/** Bloqueia um horário e remove: deixa na tela o aviso com Desfazer. */
async function avisoComDesfazer(page: Page, hora: number) {
  // Bloqueio de rodada anterior taparia o horário escolhido
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`delete from blocks where reason = ${`Vidro ${hora}`} and tenant_id in (select tenant_id from memberships where user_id = ${ADMIN})`;
  await sql.end();
  await page.goto(`/calendario?d=${todayStr()}`);
  await page.getByRole("button", { name: "Bloquear" }).click();
  await page.getByLabel("Início").selectOption(`${hora}:00`);
  await page.getByLabel("Fim").selectOption(`${hora + 1}:00`);
  await page.getByLabel("Motivo (opcional)").fill(`Vidro ${hora}`);
  await page.getByRole("button", { name: "Bloquear", exact: true }).last().click();
  await page.getByRole("button", { name: new RegExp(`Bloqueado · Vidro ${hora}`) }).click();
  // O foco no aviso segura os 6 s dele. Sem GPU cada passo do teste demora segundos: foca assim que ele aparece
  await page.evaluate(() => {
    const timer = setInterval(() => {
      const desfazer = [...document.querySelectorAll<HTMLElement>(".avisos-app button")].find((b) => b.textContent === "Desfazer");
      if (!desfazer) return;
      desfazer.focus();
      if (document.activeElement === desfazer) clearInterval(timer);
    }, 50);
  });
  await page.getByRole("button", { name: "Remover" }).click();
  // Dentro da pilha: o kit repete o texto num aviso só para leitor de tela
  await expect(page.locator(".avisos-app").getByText("Bloqueio removido")).toBeVisible();
}

/** Arquivos .js baixados que trazem o motor de vidro. */
function ouveMotor(page: Page) {
  const motor: string[] = [];
  page.on("response", async (r) => {
    if (!r.url().endsWith(".js")) return;
    const corpo = await r.text().catch(() => "");
    if (/glassMoving|data-glass-host\]\[data-glass-ready/.test(corpo)) motor.push(r.url());
  });
  return motor;
}

test("conta comum não baixa o motor", async ({ page }) => {
  const motor = ouveMotor(page);
  for (const path of ["/agenda", "/planos"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("[data-glass-host]")).toHaveCount(0);
  }
  expect(motor).toEqual([]);
});

test("conta admin tem as abas e a barra em vidro", async ({ page, context }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, "barra e abas de Pagamentos só existem no celular");
  test.slow();
  await comoAdmin(context);
  const motor = ouveMotor(page);
  await page.goto("/pagamentos");
  const abas = page.getByRole("tablist", { name: "Pagamentos" });
  // Chromium sem GPU: o vidro em software pode atrasar a primeira pintura
  await expect(abas).toHaveClass(/abas-vidro/, { timeout: 15_000 });
  await expect(page.locator(".tab-pill[data-glass-host]:visible")).toBeVisible();
  await expect(page.locator(".tab-pill[data-glass-ready]:visible")).toBeVisible();
  // A lente da aba atual continua por trás do ícone, com a altura da barra
  await page.getByRole("link", { name: "Painel" }).click();
  await expect(page.locator(".tab-pill:visible .tab-lens")).toHaveCSS("height", "52px");
  await page.goto("/pagamentos");
  // A mesma busca que dá vazio na conta comum acha o motor aqui
  expect(motor.length).toBeGreaterThan(0);
  await page.getByRole("tab", { name: "Configurar" }).click();
  await expect(page.getByRole("tab", { name: "Configurar" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#painel-configurar")).toBeVisible();
  const axe = await new AxeBuilder({ page }).include(".abas-vidro").include(".tabbar").analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
});

test("aviso em vidro: claro no modo escuro e com Desfazer que funciona", async ({ page, context }) => {
  test.slow(); // WebGL em software no CI
  await comoAdmin(context);
  await page.emulateMedia({ colorScheme: "dark" });
  // Cada projeto no seu horário: os dois rodam juntos na mesma conta
  const hora = (page.viewportSize()?.width ?? 0) >= 768 ? 14 : 12;
  await avisoComDesfazer(page, hora);
  const pilha = page.locator(".avisos-app");
  await expect(pilha).toHaveCSS("color", "rgb(23, 20, 43)");
  // Sem GPU o aviso ainda está se mexendo: pelo teclado não depende da posição. O toque está no teste de unidade
  await pilha.getByRole("button", { name: "Desfazer" }).press("Enter");
  await expect(page.getByRole("button", { name: new RegExp(`Bloqueado · Vidro ${hora}`) })).toBeVisible({ timeout: 15_000 });
});

test("sem WebGL2 a barra continua legível", async ({ page, context }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, "barra e abas de Pagamentos só existem no celular");
  await context.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, tipo: string, ...rest: unknown[]) {
      return tipo === "webgl2" ? null : (orig as (...a: unknown[]) => unknown).call(this, tipo, ...rest);
    } as typeof orig;
  });
  await comoAdmin(context);
  await page.goto("/agenda");
  const barra = page.locator(".tab-pill:visible");
  await expect(barra).toHaveAttribute("data-glass-host", "true");
  await expect(barra).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
});
