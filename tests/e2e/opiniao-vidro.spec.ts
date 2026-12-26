import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { expect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { perfilCompleto } from "./perfil-salao";
import { motorSemDesenho } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);

// Conta com a chave do vidro, a mesma do vidro-remarcacao.spec: nunca rodam juntos (umPorVez)
const CONTA = "e2e-vidro";
test.describe.configure({ mode: "serial" });

/** Conta nova a cada teste, com 8 dias de estúdio (o alerta só aparece com 7 ou mais). */
async function comVidro(context: BrowserContext) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const token = randomUUID().replace(/-/g, "");
  await sql`delete from tenants where id in (select tenant_id from memberships where user_id = ${CONTA})`;
  await sql`insert into "user" (id, name, email, "emailVerified")
    values (${CONTA}, 'Dono', ${`${CONTA}@e2e.test`}, true) on conflict (id) do nothing`;
  const p = perfilCompleto("Dono");
  const [{ id }] = await sql`insert into tenants (name, owner_name, business_phone, segments, plan, created_at)
    values ('Estúdio Opinião', ${p.ownerName}, ${p.businessPhone}, ${p.segments}, 'empresa', now() - interval '8 days') returning id`;
  await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at, page_tours_seen)
    values (${CONTA}, ${id}, now(), now(), ${PAGE_TOUR_IDS})`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${CONTA})`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
}

const pergunta = (page: Page) => page.getByRole("dialog", { name: "Quer dar sua opinião sobre o Bubbly?" });

/** O vidro só é ligado no primeiro teste: o WebGL em software do CI trava a página e os testes vizinhos a cada toque. */
async function semWebGL2(page: Page) {
  await page.addInitScript(() => {
    for (const canvas of [HTMLCanvasElement, OffscreenCanvas]) {
      const orig = canvas.prototype.getContext as (...a: unknown[]) => unknown;
      canvas.prototype.getContext = function (this: unknown, tipo: string, ...rest: unknown[]) {
        return tipo === "webgl2" ? null : orig.call(this, tipo, ...rest);
      } as never;
    }
  });
}

test("alerta em vidro pergunta primeiro e só depois abre as perguntas", async ({ page, context }) => {
  await motorSemDesenho(context);
  test.slow(); // WebGL em software no CI
  await comVidro(context);
  await page.goto("/agenda");
  await expect(pergunta(page).locator("[data-glass-ready]")).toBeVisible({ timeout: 40_000 });
  await expect(page.getByLabel("O que está faltando?")).toHaveCount(0);
  await pergunta(page).getByRole("button", { name: "Dar minha opinião" }).click();
  await expect(page.getByLabel("O que está faltando?")).toBeVisible({ timeout: 20_000 });
});

test("sem WebGL2 o painel é sólido, e responder agradece e fecha", async ({ page, context }) => {
  await semWebGL2(page);
  await comVidro(context);
  await page.goto("/agenda");
  await expect(pergunta(page)).toBeVisible({ timeout: 15_000 });
  await expect(pergunta(page).locator("[data-glass-host]")).toHaveCSS("background-image", /gradient/);
  await pergunta(page).getByRole("button", { name: "Dar minha opinião" }).click();
  const form = page.getByRole("dialog", { name: "Como está sendo usar o Bubbly?" });
  await form.getByText("9", { exact: true }).click();
  await form.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText("Obrigada pelo retorno!").first()).toBeVisible({ timeout: 15_000 });
  await expect(form).toHaveCount(0);
});

test("Agora não fecha o alerta e ele não volta", async ({ page, context }) => {
  await semWebGL2(page);
  await comVidro(context);
  await page.goto("/agenda");
  await expect(pergunta(page)).toBeVisible({ timeout: 15_000 });
  const gravou = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/agenda"));
  await pergunta(page).getByRole("button", { name: "Agora não" }).click();
  await gravou;
  await page.reload();
  await expect(page.locator("main:visible").first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(4000); // mais que a espera do alerta (ASK_EVERY_MS)
  await expect(pergunta(page)).toHaveCount(0);
});

test("conta sem a chave não vê o alerta", async ({ page, context }) => {
  const token = decodeURIComponent(
    (await context.cookies()).find((c) => c.name === "better-auth.session_token")!.value,
  ).split(".")[0]!;
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update tenants set created_at = now() - interval '8 days'
    where id in (select m.tenant_id from memberships m join session s on s."userId" = m.user_id where s.token = ${token})`;
  await sql.end();
  await page.goto("/agenda");
  await expect(page.locator("main:visible").first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(4000); // mais que a espera do alerta (ASK_EVERY_MS)
  await expect(pergunta(page)).toHaveCount(0);
});
