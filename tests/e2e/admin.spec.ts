import AxeBuilder from "@axe-core/playwright";
import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext } from "@playwright/test";
import postgres from "postgres";
import { expect, test } from "./fixtures";
import { perfilCompleto } from "./perfil-salao";
import { motorSemDesenho } from "./sem-webgl2";

// O servidor de teste sobe com ADMIN_USER_IDS=e2e-admin (playwright.config.ts).
const ADMIN = "e2e-admin";
// Todos os testes mexem no mesmo usuário admin (o id fica fixo no ambiente): um de cada vez.
test.describe.configure({ mode: "serial" });

/** Troca o cookie do contexto por uma sessão do admin. */
async function loginAsAdmin(context: BrowserContext) {
  // O admin tem o vidro ligado; aqui o assunto é o painel
  await motorSemDesenho(context);
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const token = randomUUID().replace(/-/g, "");
  const sid = randomUUID();
  await sql`insert into "user" (id, name, email, "emailVerified")
            values (${ADMIN}, 'Dono', 'dono@e2e.test', true)
            on conflict (id) do nothing`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${sid}, now() + interval '1 day', ${token}, ${ADMIN})`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
}

test("quem não é admin vê 404 em todo o painel", async ({ page }) => {
  for (const path of ["/admin", "/admin/verificar", "/admin/ativar-2fa", "/admin/seguranca", "/admin/assinantes", "/admin/pagamentos", "/admin/uso", "/admin/suporte", "/admin/avisos"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Não encontramos isto" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Painel do dono" })).toHaveCount(0);
  }
});

test("sem login, /admin responde 404 (não manda para o login)", async ({ browser }) => {
  const ctx = await browser.newContext();
  const res = await (await ctx.newPage()).goto("/admin");
  expect(res?.status()).toBe(404);
  await ctx.close();
});

test("depois do login, o dono cai direto no /admin e o salão no Painel", async ({ page, context }) => {
  await page.goto("/entrar");
  await expect(page).toHaveURL(/\/agenda$/);
  await loginAsAdmin(context);
  await page.goto("/entrar");
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Visão geral", level: 1 })).toBeVisible();
  for (const path of ["/admin/verificar", "/admin/ativar-2fa"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { name: "Não encontramos isto" })).toBeVisible();
  }
});

test("o dono abre o painel, sem cache e fora do Google", async ({ page, context }) => {
  await loginAsAdmin(context);
  const res = await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Visão geral" })).toBeVisible();
  const h = res!.headers();
  expect(h["cache-control"]).toContain("no-store");
  expect(h["x-robots-tag"]).toBe("noindex, nofollow");
  await page.goto("/admin/seguranca");
  await expect(page.getByRole("heading", { name: "Últimos acessos" })).toBeVisible();
  await expect(page.getByText("Abriu a visão geral").first()).toBeVisible();
});

test("telas do painel: visão geral real, assinantes e pagamentos vazios até a cobrança, CSV", async ({ page, context }) => {
  await loginAsAdmin(context);

  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Visão geral", level: 1 })).toBeVisible();
  await expect(page.getByText("Dados de exemplo.")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Agendamentos em 12 meses" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Parados há 7+ dias" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cobrança ainda não está no ar" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  // Sem cobrança no ar: Assinantes e Pagamentos mostram estado vazio honesto, nunca número inventado.
  await page.goto("/admin/assinantes");
  await expect(page.getByRole("heading", { name: "Assinantes", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cobrança ainda não está no ar" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.goto("/admin/assinantes?salao=qualquer");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.goto("/admin/pagamentos?mes=lixo");
  await expect(page.getByRole("heading", { name: "Pagamentos", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cobrança ainda não está no ar" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  const res = await page.request.get("/admin/pagamentos/export?mes=2026-10");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toContain('filename="bubbly-pagamentos-2026-10.csv"');
  expect(res.headers()["cache-control"]).toContain("no-store");
  expect(await res.text()).toMatch(/^﻿Data;Estabelecimento;Plano;Método;Status;Valor;Taxa;Líquido;Id MP\r\n/);

  await page.goto("/admin/uso");
  await expect(page.getByRole("heading", { name: "Uso", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Por estabelecimento" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.goto("/admin/seguranca");
  await expect(page.getByRole("heading", { name: "Aparelhos conectados" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await expect(page.getByText("Exportou pagamentos").first()).toBeVisible();
});

test("quem não é admin não baixa o CSV", async ({ page }) => {
  const res = await page.request.get("/admin/pagamentos/export?mes=2026-10", { maxRedirects: 0 });
  expect(res.status()).not.toBe(200);
  expect(await res.text()).not.toContain("Estabelecimento;Plano");
});

test("suporte: o dono responde e resolve um chamado, troca o número e publica aviso", async ({ page, context, browser }) => {
  test.setTimeout(90_000);
  // Salão (outro contexto, celular) abre um chamado
  const salon = await browser.newContext({ viewport: { width: 393, height: 660 }, isMobile: true, hasTouch: true });
  const sp = await salon.newPage();
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const uid = randomUUID();
  const token = randomUUID().replace(/-/g, "");
  await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, 'Ana', ${uid + "@e2e.test"}, true)`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${uid})`;
  // nome comprido de propósito: a linha do chamado corta com reticências, sem alargar o bloco
  const salonName = `Salão Suporte ${uid.slice(0, 6)} com um nome bem comprido para o celular`;
  const p = perfilCompleto("Ana");
  const [{ id: tid }] = await sql`insert into tenants (name, owner_name, business_phone, segments)
    values (${salonName}, ${p.ownerName}, ${p.businessPhone}, ${p.segments}) returning id`;
  await sql`insert into memberships (user_id, tenant_id, tour_done_at) values (${uid}, ${tid}, now())`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await salon.addCookies([{ name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" }]);

  await sp.goto("/ajustes/suporte");
  await expect(sp.getByRole("heading", { level: 1, name: "Ajuda e suporte" })).toBeVisible();
  expect((await new AxeBuilder({ page: sp }).analyze()).violations).toEqual([]);

  const salonSheet = sp.getByRole("dialog");
  // Antes da hidratação o botão não abre: repete até a folha aparecer
  await expect(async () => {
    await sp.getByRole("button", { name: "Abrir chamado" }).click({ timeout: 1000 });
    await expect(salonSheet).toBeVisible({ timeout: 1000 });
  }).toPass();
  await salonSheet.getByLabel("Conte o que aconteceu ou o que você precisa").fill("Os lembretes não saíram hoje");
  await salonSheet.getByRole("button", { name: "Enviar chamado" }).click();
  await expect(sp).toHaveURL(/\?chamado=\d+$/);
  const number = new URL(sp.url()).searchParams.get("chamado")!;

  // Dono vê o chamado na fila, abre e responde
  await loginAsAdmin(context);
  await page.goto("/admin/suporte");
  await expect(page.getByRole("heading", { name: "Suporte", level: 1 })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const row = page.getByRole("link", { name: new RegExp(`#${number}`) });
  expect(await row.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
  await row.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Os lembretes não saíram hoje", { exact: false }).first()).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Responder" })).toBeDisabled();
  const field = sheet.getByLabel(`Sua mensagem no chamado #${number}`);
  await field.fill("Já conferi: o WhatsApp estava desconectado.");
  await sheet.getByRole("button", { name: "Responder" }).click();
  await expect(field).toHaveValue("");
  await expect(sheet.getByText("Já conferi: o WhatsApp estava desconectado.")).toBeVisible();

  // O salão vê a novidade no Painel e em Ajustes; ambas somem depois de abrir o chamado
  const news = sp.getByRole("link", { name: new RegExp(`Novidade no chamado #${number}`) });
  await sp.goto("/agenda");
  await expect(news).toBeVisible();
  await sp.goto("/ajustes");
  await expect(sp.getByText("1 nova").filter({ visible: true })).toBeVisible();
  // Marcar como lida é uma action depois de abrir: repete até o Painel refletir
  await expect(async () => {
    await sp.goto(`/ajustes/suporte?chamado=${number}`);
    await expect(salonSheet.getByText("Já conferi: o WhatsApp estava desconectado.")).toBeVisible({ timeout: 2000 });
    await sp.goto("/agenda");
    await expect(sp.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(news).toHaveCount(0, { timeout: 1000 });
  }).toPass();
  await sp.goto("/ajustes");
  await expect(sp.getByText("1 nova")).toHaveCount(0);

  // Dono resolve
  await sheet.getByRole("button", { name: "Concluir chamado" }).click();
  await sheet.getByLabel("Nota de conclusão").fill("Tudo certo por aqui.");
  await sheet.getByRole("button", { name: "Concluir", exact: true }).click();
  await expect(sheet.getByText("Concluído", { exact: false }).first()).toBeVisible();
  await expect(field).toHaveCount(0);
  await sp.goto(`/ajustes/suporte?chamado=${number}`);
  await expect(salonSheet.getByRole("heading", { name: "Chamado concluído" })).toBeVisible();
  await expect(salonSheet.getByRole("button", { name: "Ainda preciso de ajuda" })).toBeVisible();

  // Número do suporte: o dono troca e o salão já vê o link novo
  await page.goto("/admin/suporte");
  await page.getByLabel("Número do suporte").fill("(11) 98765-4321");
  await page.getByRole("region", { name: "Número mostrado no app" }).getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Número salvo")).toBeVisible();
  await sp.goto("/ajustes/suporte");
  await expect(sp.getByRole("link", { name: "WhatsApp do suporte" })).toHaveAttribute("href", /wa\.me\/5511987654321/);
  const cleanup = postgres(process.env.DATABASE_URL!, { max: 1 });
  await cleanup`delete from platform_support_contact`;
  await cleanup.end();

  // Aviso do dono: publica, aparece no Painel, o salão fecha; o dono encerra
  await page.goto("/admin/avisos");
  await expect(page.getByRole("heading", { name: "Novo aviso" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const title = `Manutenção ${uid.slice(0, 6)}`;
  await page.getByLabel("Título").fill(title);
  await page.getByLabel("Texto").fill("O app fica fora do ar das 23h às 23h30.");
  await page.getByRole("button", { name: "Publicar para todos" }).click();
  await expect(page.getByRole("button", { name: `Encerrar aviso: ${title}` })).toBeVisible();

  await sp.goto("/agenda");
  const card = sp.getByRole("region", { name: `Aviso do Bubbly: ${title}` });
  await expect(card).toBeVisible();
  // Só o cartão (a faixa da semana do Painel tem a sua própria checagem)
  expect((await new AxeBuilder({ page: sp }).include('section[aria-label^="Aviso do Bubbly"]').analyze()).violations).toEqual([]);
  await card.getByRole("button", { name: `Fechar aviso: ${title}` }).click();
  await expect(card).toHaveCount(0);
  await sp.reload();
  await expect(sp.getByRole("region", { name: `Aviso do Bubbly: ${title}` })).toHaveCount(0);

  await page.getByRole("button", { name: `Encerrar aviso: ${title}` }).click();
  await expect(page.getByRole("heading", { name: "Encerrados" })).toBeVisible();
  await salon.close();
});

/** Código do app autenticador (TOTP, RFC 6238) a partir da chave em base32 mostrada na tela. */
function totp(secret: string, now = Date.now()) {
  const bits = [...secret.replace(/=+$/, "").toUpperCase()]
    .map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"))
    .join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(now / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1]! & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

test("Recebimento: o dono sem autenticador ativa na própria tela e depois conecta", async ({ page, context }, info) => {
  test.skip(!process.env.MP_BILLING_CLIENT_ID, "precisa das chaves MP_BILLING_* no servidor de teste");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`delete from "twoFactor" where "userId" = ${ADMIN}`;
  await sql`update "user" set "twoFactorEnabled" = false where id = ${ADMIN}`;
  await sql.end();
  await loginAsAdmin(context);
  await page.goto("/admin/recebimento");
  await expect(page.getByRole("button", { name: "Conectar Mercado Pago" })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath("1-ativar.png"), fullPage: true });
  await page.getByRole("button", { name: "Ativar autenticador" }).click();
  const secret = await page.getByText("Está no celular?").locator("span").innerText();
  await page.screenshot({ path: info.outputPath("2-qr.png"), fullPage: true });
  await page.getByRole("button", { name: "Já guardei, continuar" }).click();
  await page.getByLabel("3. Código de 6 números que aparece no app").fill(totp(secret));
  await page.getByRole("button", { name: "Confirmar" }).click();
  await expect(page.getByRole("button", { name: "Conectar Mercado Pago" })).toBeVisible();
});
