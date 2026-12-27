import AxeBuilder from "@axe-core/playwright";
import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { expect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { perfilCompleto } from "./perfil-salao";
import { motorSemDesenho, semWebGL2, vidroLigado } from "./sem-webgl2";
import { tecladoFalso } from "./teclado-falso";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);

// Conta com a chave do vidro só deste arquivo (ADMIN_USER_IDS em playwright.config.ts)
const CONTA = "e2e-vidro-padrao";
test.describe.configure({ mode: "serial" });

/** Estúdio novo com duas clientes, dois serviços, um produto e um áudio recebido. */
async function estudio(context: BrowserContext, plan: "individual" | "empresa" = "individual") {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const token = randomUUID().replace(/-/g, "");
  await sql`delete from tenants where id in (select tenant_id from memberships where user_id = ${CONTA})`;
  await sql`insert into "user" (id, name, email, "emailVerified")
    values (${CONTA}, 'Dono', ${`${CONTA}@e2e.test`}, true) on conflict (id) do nothing`;
  const p = perfilCompleto("Dono");
  const [{ id }] = await sql`insert into tenants (name, owner_name, business_phone, segments, plan, billing_test, trial_ends_at, monthly_goal_cents)
    values ('Estúdio Vidro', ${p.ownerName}, ${p.businessPhone}, ${p.segments}, ${plan}, true, now() + interval '30 hours', 500000) returning id`;
  await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at, page_tours_seen)
    values (${CONTA}, ${id}, now(), now(), ${PAGE_TOUR_IDS})`;
  // A Gestão só abre com 2 profissionais
  if (plan === "empresa") {
    await sql`insert into professionals (tenant_id, display_name, position) values (${id}, 'Dono', 0), (${id}, 'Bia', 1)`;
    // Com expediente aparece "Onde sobra horário", que tem dica de vidro no computador
    await sql`insert into working_hours (tenant_id, weekday, opens, closes, professional_id)
      select ${id}, d, '09:00', '18:00', p.id from professionals p, generate_series(0, 6) d where p.tenant_id = ${id}`;
  }
  await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${id}, 'Pé e mão', 90, 8000), (${id}, 'Esmaltação em gel', 60, 12000)`;
  const [maria] = await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Maria Souza', '+5511900000083'), (${id}, 'Ana Lima', '+5511900000084') returning id`;
  await sql`insert into products (tenant_id, name, use_kind, price_cents, min_stock) values (${id}, 'Creme de mãos', 'sale', 3500, 3)`;
  await sql`insert into messages (tenant_id, client_id, direction, kind, body, external_id) values (${id}, ${maria.id}, 'in', 'client', '[áudio]', ${`AUDIO-${token}`})`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${CONTA})`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
  return maria.id as string;
}

const lupa = async (page: Page) => {
  const campo = page.getByRole("combobox", { name: "Buscar no Bubbly" });
  // Logo que a página chega o toque pode cair antes de a lupa escutar
  await expect(async () => {
    await page.getByRole("button", { name: /^Buscar no Bubbly|^Buscar$/ }).first().click({ timeout: 1_000 });
    await expect(campo).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
  return campo;
};

/** Dois segundos de silêncio em WAV. */
function silencio() {
  const data = Buffer.alloc(16_000, 128);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(8000, 24);
  head.writeUInt32LE(8000, 28);
  head.writeUInt16LE(1, 32);
  head.writeUInt16LE(8, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

test("a lupa acha cliente, serviço e tela", async ({ page, context }) => {
  await semWebGL2(context);
  const maria = await estudio(context);
  await page.goto("/ajustes");
  let campo = await lupa(page);
  // Computador: título da lupa em vidro. Celular: grupo da lista
  await expect(page.getByRole("heading", { name: "Mais usados" }).or(page.getByRole("group", { name: "Mais usados" }))).toBeVisible();
  await campo.fill("mária");
  await page.getByRole("option", { name: /Maria Souza/ }).click();
  await expect(page).toHaveURL(new RegExp(`/clientes(\\?c=${maria})?$`));
  await expect(page.getByRole("button", { name: "Mais", exact: true })).toBeVisible({ timeout: 15_000 });

  await page.goto("/ajustes");
  campo = await lupa(page);
  await campo.fill("esmaltacao");
  await page.getByRole("option", { name: /Esmaltação em gel/ }).click();
  await expect(page.getByRole("searchbox", { name: "Buscar serviço" })).toHaveValue("Esmaltação em gel");

  campo = await lupa(page);
  await campo.fill("nota fiscal");
  await expect(page.getByRole("link", { name: "Pedir ao suporte" })).toHaveAttribute("href", /texto=nota%20fiscal/);
  const { violations } = await new AxeBuilder({ page }).include("[role=dialog], dialog[open]").analyze();
  expect(violations).toEqual([]);
});

// Bug: a lista da lupa media a tela inteira e passava por baixo do teclado. No celular o campo fica colado nele
test("com o teclado aberto, o campo da lupa fica logo acima dele e os resultados acima do campo", async ({ page, context }, info) => {
  test.skip(info.project.name !== "iphone-15", "teclado na tela só no celular");
  await semWebGL2(context);
  await tecladoFalso(context);
  await estudio(context);
  await page.goto("/ajustes");
  const campo = await lupa(page);
  await campo.click();
  const teclado = 336;
  await page.evaluate((px) => (window as unknown as { __teclado: (n: number) => void }).__teclado(px), teclado);
  // "a" traz clientes, serviços e telas: lista cheia e a linha de filtros
  await campo.fill("a");
  await expect(page.getByRole("option", { name: /Ana Lima/ })).toBeVisible();

  const medir = () =>
    page.evaluate((px) => {
      const folha = document.querySelector<HTMLElement>("[data-vaul-drawer]")!;
      const caixa = folha.querySelector("[role=combobox]")!.getBoundingClientRect();
      const lista = folha.querySelector("[data-vaul-no-drag]")!.getBoundingClientRect();
      return {
        vao: Math.round(window.innerHeight - px - caixa.bottom),
        listaAcima: Math.round(caixa.top - lista.bottom),
        folha: folha.scrollHeight - folha.clientHeight,
      };
    }, teclado);
  // A folha sobe com o teclado numa transição
  await page.waitForTimeout(1000);
  await expect.poll(async () => (await medir()).vao).toBeGreaterThanOrEqual(0);
  const { vao, listaAcima, folha } = await medir();
  expect(vao).toBeLessThanOrEqual(24);
  expect(listaAcima).toBeGreaterThanOrEqual(0);
  // Só a lista rola
  expect(folha).toBeLessThanOrEqual(1);
});

test("áudio do cliente toca na conversa e, se não baixar, dá para tentar de novo",async ({ page, context }) => {
  await semWebGL2(context);
  const maria = await estudio(context);
  let cai = true;
  await page.route("**/api/conversas/audio/*", (r) =>
    cai ? r.fulfill({ status: 502 }) : r.fulfill({ body: silencio(), contentType: "audio/wav" }),
  );
  await page.goto(`/agenda?conversa=${maria}`);
  await expect(page.getByText("O áudio não baixou")).toBeVisible({ timeout: 15_000 });
  cai = false;
  await page.getByRole("button", { name: "Tentar baixar de novo" }).click();
  await page.getByRole("button", { name: "Tocar áudio de Maria, 0:02" }).click();
  await expect(page.getByRole("button", { name: "Pausar áudio de Maria" })).toBeVisible();
  // Chega ao fim e volta ao começo
  await expect(page.getByRole("button", { name: /^Tocar áudio de Maria/ })).toBeVisible({ timeout: 8_000 });
  await expect(page.getByRole("slider", { name: "Posição do áudio" })).toHaveAttribute("aria-valuenow", "0");
});

test("sem internet, salvar avisa e não perde o que foi escrito", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  await page.goto("/clientes");
  await vidroLigado(page);
  await page.getByRole("button", { name: /^Maria Souza/ }).click();
  await page.getByRole("button", { name: "Mais", exact: true }).click();
  await page.getByRole("menuitem", { name: "Editar" }).click();
  const nome = page.getByRole("textbox", { name: "Nome" });
  await nome.fill("Maria Souza Prado");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Sem conexão" })).toBeVisible();
  await expect(nome).toHaveValue("Maria Souza Prado");
  await context.setOffline(false);
  await page.getByRole("button", { name: /Salvar|Tentar de novo/ }).last().click();
  await expect(page.getByRole("button", { name: /^Maria Souza Prado/ }).first()).toBeVisible({ timeout: 15_000 });
});

test("abas de Produtos e calendário do período", async ({ page, context }, testInfo) => {
  await motorSemDesenho(context);
  test.setTimeout(120_000);
  await estudio(context, "empresa");
  await page.goto("/produtos");
  await vidroLigado(page);
  const estoque = page.getByRole("tab", { name: "Estoque" });
  await estoque.click();
  await expect(estoque).toHaveAttribute("aria-selected", "true");
  // A lente que desliza é desenhada neste canvas
  await expect(page.locator(".abas-vidro > canvas")).toBeAttached({ timeout: 30_000 });

  await page.goto("/gestao");
  if (testInfo.project.name === "desktop") {
    // A dica chega depois da tela: o mouse sai e volta até ela responder
    await expect(async () => {
      await page.mouse.move(0, 0);
      await page.getByRole("cell", { name: /ocupado|sem dado/ }).first().hover();
      await expect(page.getByRole("tooltip")).toBeVisible({ timeout: 2_000 });
    }).toPass({ timeout: 30_000 });
  }
  await page.getByRole("button", { name: "Escolher…" }).click();
  await page.getByRole("button", { name: /^De/ }).click();
  await page.getByRole("button", { name: /^10, / }).click();
  await page.getByRole("button", { name: "Ver período" }).click();
  await expect(page).toHaveURL(/p=\d{4}-\d{2}-10/);
});
