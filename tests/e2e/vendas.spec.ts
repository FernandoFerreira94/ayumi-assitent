import type { Page } from "@playwright/test";
import postgres from "postgres";
import { expect, test } from "./fixtures";

/**
 * Vender ou cobrar (venda de produtos): avulsa, junto do atendimento, separado, QR da chave Pix, cancelamento e
 * largura estreita. Produtos e horários entram direto no banco _test.
 */
async function seed(page: Page, { stock = 20, appointments = 0, price = 3000, pixKey = true } = {}) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const cookie = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token")!;
  const token = decodeURIComponent(cookie.value).split(".")[0];
  const [{ tid }] = await sql`select m.tenant_id as tid from session s join memberships m on m.user_id = s."userId" where s.token = ${token}`;
  if (pixKey) await sql`update tenants set pix_key = 'pix@e2e.test', address_city = 'Taubaté' where id = ${tid}`;
  const [{ id: pid }] = await sql`insert into products (tenant_id, name, use_kind, price_cents, cost_cents)
    values (${tid}, 'Pomada', 'sale', ${price}, 1500) returning id`;
  await sql`insert into stock_moves (tenant_id, product_id, kind, qty, unit_cost_cents) values (${tid}, ${pid}, 'purchase', ${stock}, 1500)`;
  const ids: string[] = [];
  if (appointments) {
    const [{ id: sid }] = await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'Corte', 60, 6000) returning id`;
    for (let i = 0; i < appointments; i++) {
      const [{ id: cid }] = await sql`insert into clients (tenant_id, name, phone_e164)
        values (${tid}, ${i ? "Lucas Lima" : "Ana Souza"}, ${`+551190000009${i}`}) returning id`;
      const [{ id: pro }] = await sql`insert into professionals (tenant_id, display_name) values (${tid}, ${`Profissional ${i + 1}`}) returning id`;
      const [{ id }] = await sql`insert into appointments (tenant_id, professional_id, client_id, service_id, starts_at, ends_at, price_cents, status)
        values (${tid}, ${pro}, ${cid}, ${sid}, now() - interval '10 minutes', now() + interval '50 minutes', 6000, 'confirmed') returning id`;
      ids.push(id);
    }
  }
  await sql.end();
  const stockNow = async () => {
    const q = postgres(process.env.DATABASE_URL!, { max: 1 });
    const [{ n }] = await q`select coalesce(sum(qty), 0)::int as n from stock_moves where product_id = ${pid}`;
    await q.end();
    return n as number;
  };
  return { tid: tid as string, pid: pid as string, ids, stockNow };
}

const folha = (page: Page) => page.getByRole("dialog", { name: "Vender ou cobrar" });
const maisPomada = (page: Page) => folha(page).getByRole("button", { name: "Pomada", exact: true });
const conferir = (page: Page) => folha(page).getByRole("button", { name: "Conferir", exact: true });
const resumo = (page: Page) => page.getByRole("alertdialog");
/** Antes da hidratação o toque não faz nada: repete até a folha abrir. */
async function abrirVenda(page: Page) {
  await expect(async () => {
    await page.getByRole("button", { name: "Vender", exact: true }).click({ timeout: 1000 });
    await expect(folha(page)).toBeVisible({ timeout: 2000 });
  }).toPass();
}
const semRolagemLateral = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

async function venderAvulsaDuas(page: Page) {
  await page.goto("/produtos");
  await abrirVenda(page);
  await maisPomada(page).click();
  await folha(page).getByRole("button", { name: "Mais um: Pomada" }).click();
}

test("avulsa em dinheiro: resumo, voltar não grava, toque duplo grava uma vez e cancelar devolve o estoque", async ({ page }) => {
  const { stockNow } = await seed(page);
  await venderAvulsaDuas(page);
  await folha(page).getByRole("radio", { name: "Dinheiro" }).click();
  await conferir(page).click();
  await expect(resumo(page)).toContainText("Pomada: de 20 para 18 un.");
  await resumo(page).getByRole("button", { name: "Voltar" }).click();
  expect(await stockNow()).toBe(20);

  await conferir(page).click();
  await resumo(page).getByRole("button", { name: /Registrar venda de R\$\s60,00/ }).dblclick();
  await expect(page.getByText("Venda registrada", { exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Pagamento registrado" })).toContainText("agora 18 un.");
  await page.getByRole("button", { name: "Pronto" }).click();
  expect(await stockNow()).toBe(18);
  await expect(page.getByRole("group", { name: "Vendido no mês" })).toContainText(/R\$\s60,00/);
  await expect(page.getByRole("group", { name: "Lucro bruto" })).toContainText(/R\$\s30,00/);

  await page.getByRole("tab", { name: "Vendas" }).click();
  const linhas = page.getByRole("tabpanel", { name: "Vendas" }).getByRole("button", { name: /Pomada \(2\)/ });
  await expect(linhas.filter({ visible: true })).toHaveCount(1);
  await linhas.filter({ visible: true }).click();
  const venda = page.getByRole("dialog", { name: "Venda", exact: true });
  await venda.getByRole("button", { name: "Cancelar venda" }).click();
  await expect(resumo(page)).toContainText("O dinheiro não volta sozinho");
  await resumo(page).getByRole("button", { name: "Cancelar venda" }).click();
  await expect(page.getByText("Venda cancelada", { exact: true })).toBeVisible();
  expect(await stockNow()).toBe(20);
});

test("chave Pix: QR, fechar e reabrir pela faixa, e 'Já caiu na conta' baixa o estoque", async ({ page }) => {
  const { stockNow } = await seed(page);
  await venderAvulsaDuas(page);
  await conferir(page).click();
  await resumo(page).getByRole("button", { name: /Gerar QR Code de R\$\s60,00/ }).click();
  const qr = page.getByRole("dialog", { name: "Mostre ao cliente" });
  await expect(qr.getByRole("img", { name: /QR Code Pix/ })).toBeVisible();
  await expect(qr).toContainText("O Bubbly não vê esse Pix");
  expect(await stockNow()).toBe(20);

  await page.keyboard.press("Escape");
  await expect(qr).toBeHidden();
  await page.reload();
  // Com um QR aberto, a folha oferece reabrir no topo
  await abrirVenda(page);
  await expect(folha(page).getByRole("button", { name: /aguardando/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: /QR Code de R\$\s60,00 aguardando/ }).click();
  await qr.getByRole("button", { name: "Já caiu na conta" }).click();
  expect(await stockNow()).toBe(20);
  await resumo(page).getByRole("button", { name: /Sim, recebi R\$\s60,00/ }).click();
  await expect(page.getByRole("dialog", { name: "Pagamento recebido" })).toBeVisible();
  expect(await stockNow()).toBe(18);
});

test("um atendimento agora vem escolhido; só produtos, depois cobra o resto e quita", async ({ page }) => {
  await seed(page, { appointments: 1 });
  await page.goto("/produtos?vender=1");
  await expect(folha(page).getByRole("radio", { name: /Ana Souza/ })).toHaveAttribute("aria-checked", "true");
  await expect(folha(page).getByRole("radio", { name: /Ana Souza/ })).toContainText(/Falta R\$\s60,00/);
  await expect(folha(page).locator("[data-total]")).toHaveText(/R\$\s60,00/);
  await maisPomada(page).click();
  await expect(folha(page).getByRole("radio", { name: /Tudo junto/ })).toHaveAttribute("aria-checked", "true");
  await folha(page).getByRole("radio", { name: /Só produtos/ }).click();
  await folha(page).getByRole("radio", { name: "Cartão" }).click();
  await conferir(page).click();
  await expect(resumo(page)).toContainText(/Corte, R\$\s60,00/);
  await resumo(page).getByRole("button", { name: /Registrar venda de R\$\s30,00/ }).click();
  const pago = page.getByRole("dialog", { name: "Pagamento registrado" });
  await expect(pago).toContainText(/Ainda falta R\$\s60,00/);
  await pago.getByRole("button", { name: /Cobrar R\$\s60,00 agora/ }).click();
  await expect(resumo(page)).toContainText(/Falta do atendimento/);
  await resumo(page).getByRole("button", { name: /Registrar venda de R\$\s60,00/ }).click();
  await expect(page.getByRole("dialog", { name: "Pagamento registrado" })).toContainText("Atendimento de Ana quitado");
});

test("dois atendimentos agora: nenhum vem escolhido", async ({ page }) => {
  await seed(page, { appointments: 2 });
  await page.goto("/produtos?vender=1");
  await expect(folha(page).getByRole("radio", { name: "Venda avulsa" })).toHaveAttribute("aria-checked", "true");
});

test("pelo cartão do atendimento: horário escolhido e Tudo junto marcado", async ({ page }) => {
  await seed(page, { appointments: 1 });
  await page.goto("/agenda");
  await expect(async () => {
    await page.getByRole("button", { name: /^Ana Souza, Corte/ }).first().click({ timeout: 1000 });
    await expect(page.getByRole("button", { name: "Vender produto" }).first()).toBeVisible({ timeout: 2000 });
  }).toPass();
  await page.getByRole("button", { name: "Vender produto" }).first().click();
  await expect(folha(page).getByRole("radio", { name: /Ana Souza/ })).toHaveAttribute("aria-checked", "true");
  await maisPomada(page).click();
  await expect(folha(page).getByRole("radio", { name: /Tudo junto/ })).toHaveAttribute("aria-checked", "true");
  await expect(folha(page).locator("[data-total]")).toHaveText(/R\$\s90,00/);
});

test("conta só para consulta: sem o botão Vender", async ({ page }) => {
  const { tid } = await seed(page);
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update tenants set billing_test = true, read_only_since = now() where id = ${tid}`;
  await sql.end();
  await page.goto("/produtos");
  await expect(page.getByRole("button", { name: /^Pomada/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Vender/ })).toHaveCount(0);
});

for (const [largura, altura] of [
  [365, 800],
  [402, 800],
  [820, 1180],
  [1440, 900],
] as const) {
  test(`${largura} px: sem rolagem lateral, valor grande inteiro e folha com um produto até "Como"`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: altura });
    await seed(page, { price: 1234567 });
    await page.goto("/produtos");
    await abrirVenda(page);
    await maisPomada(page).click();
    await expect(folha(page).getByRole("radio", { name: "Dinheiro" })).toBeInViewport({ ratio: 1 });
    await expect(conferir(page)).toBeInViewport({ ratio: 1 });
    await semRolagemLateral(page);
    if (process.env.PRINTS) await page.screenshot({ path: `${process.env.PRINTS}/vender-${largura}.png` });
    await folha(page).getByRole("radio", { name: "Dinheiro" }).click();
    await conferir(page).click();
    await resumo(page).getByRole("button", { name: /Registrar venda/ }).click();
    await page.getByRole("button", { name: "Pronto" }).click();
    const vendido = page.getByRole("group", { name: "Vendido no mês" });
    await expect(vendido).toContainText(/R\$\s12\.345,67/);
    expect(await vendido.evaluate((e) => [...e.querySelectorAll("span")].every((s) => s.scrollWidth <= s.clientWidth + 1))).toBe(true);
    await semRolagemLateral(page);
    await page.getByRole("tab", { name: "Vendas" }).click();
    await semRolagemLateral(page);
    if (process.env.PRINTS) await page.screenshot({ path: `${process.env.PRINTS}/vendas-${largura}.png` });
  });
}
