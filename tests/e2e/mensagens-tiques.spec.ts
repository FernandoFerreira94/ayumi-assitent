import { randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { expect, test } from "./fixtures";

/** Prints para o PR: SHOTS=<pasta> pnpm test:e2e tests/e2e/mensagens-tiques.spec.ts (MP_ENABLED=true mostra o sinal) */
const SHOTS = process.env.SHOTS;
const MP = process.env.MP_ENABLED === "true";

/**
 * O agendamento do print (03/12): sinal pedido pelo Mercado Pago, link e agendamento enviados, mas o celular do
 * cliente sem internet (WhatsApp recebeu, não entregou) e a confirmação ainda por sair.
 */
async function prepara(context: BrowserContext, delivery: "sent" | "read") {
  const token = decodeURIComponent(
    (await context.cookies()).find((c) => c.name === "better-auth.session_token")!.value,
  ).split(".")[0];
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [{ tenant_id: tid }] = await sql`select m.tenant_id from session s join memberships m on m.user_id = s."userId"
    where s.token = ${token}`;
  await sql`update tenants set whatsapp_instance = ${"studio-" + randomUUID().slice(0, 8)} where id = ${tid}`;
  const [{ id: cid }] =
    await sql`insert into clients (tenant_id,name,phone_e164) values (${tid},'Colinas OS','+5512981110000') returning id`;
  const [{ id: sid }] =
    await sql`insert into services (tenant_id,name,duration_min,price_cents) values (${tid},'Esmaltação',60,4450) returning id`;
  const starts = new Date(Date.now() + 4 * 86_400_000);
  starts.setUTCHours(13, 30, 0, 0);
  const sentAt = new Date(Date.now() - 10 * 60_000);
  const [{ id: aid }] = await sql`insert into appointments
    (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,deposit_requested_cents,booking_sent_at)
    values (${tid},${cid},${sid},${starts},${new Date(starts.getTime() + 3_600_000)},4450,'pending_confirmation',900,${sentAt})
    returning id`;
  await sql`insert into messages (tenant_id,client_id,appointment_id,direction,kind,body,external_id,delivery,created_at)
    values (${tid},${cid},${aid},'out','auto_reply',${"Oi! Seu horário está agendado. Sinal: https://app.test/p/abc"},
    ${randomUUID()},${delivery},${sentAt})`;
  await sql`insert into payments_online (tenant_id,appointment_id,client_id,amount_cents,link_token_hash,expires_at,created_at)
    values (${tid},${aid},${cid},900,${randomUUID()},${new Date(Date.now() + 9 * 3_600_000)},${sentAt})`;
  return sql;
}

async function abre(page: Page) {
  await page.goto("/agendamentos");
  await page.getByRole("button", { name: /Colinas OS/ }).click();
  const folha = page.getByRole("dialog", { name: "Colinas OS" });
  await expect(folha).toBeVisible();
  return folha;
}

/** Nada passa da largura da tela: nem a página, nem a folha, nem o cartão. */
async function semRolagemLateral(page: Page) {
  const r = await page.evaluate(() => {
    const dlg = document.querySelector('[role="dialog"]') as HTMLElement;
    const card = dlg.querySelector("li") as HTMLElement;
    return {
      page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      sheet: dlg.scrollWidth - dlg.clientWidth,
      cardRight: card.getBoundingClientRect().right - window.innerWidth,
    };
  });
  expect(r.page, "página com rolagem lateral").toBeLessThanOrEqual(0);
  expect(r.sheet, "folha mais larga que a tela").toBeLessThanOrEqual(0);
  expect(r.cardRight, "cartão passa da borda direita").toBeLessThanOrEqual(0);
}

for (const width of [320, 375, 430]) {
  test(`folha do agendamento cabe na tela de ${width}px com mensagens e sinal`, async ({ page, context }) => {
    await page.setViewportSize({ width, height: 860 });
    const sql = await prepara(context, "sent");
    const folha = await abre(page);
    const linha = folha.getByRole("button", { name: /Mensagens ao cliente/ });
    await expect(linha).toContainText("Agendamento enviado, ainda não entregue");
    // Sinal pendente (o cenário): a 2ª mensagem é a cobrança do sinal, não o pedido de confirmação
    await expect(linha).toContainText(/cobrança do sinal/);
    if (MP) await expect(folha.getByText("Link enviado, ainda não entregue")).toBeVisible();
    // O quadradinho da linha segue o padrão: fundo cheio e desenho branco
    const cor = await linha.locator(".icon-tile svg").evaluate((el) => getComputedStyle(el).color);
    expect(cor).toBe("rgb(255, 255, 255)");
    await semRolagemLateral(page);
    if (SHOTS && width !== 320)
      await page.screenshot({ path: `${SHOTS}/celular-${width}-enviada.png`, fullPage: false });
    await sql.end();
  });
}

test("mensagens lidas mostram os 2 tiques azuis na folha das mensagens", async ({ page, context }) => {
  const sql = await prepara(context, "read");
  const folha = await abre(page);
  await expect(folha.getByRole("button", { name: /Mensagens ao cliente/ })).toContainText("Agendamento lido");
  await folha.getByRole("button", { name: /Mensagens ao cliente/ }).click();
  const msgs = page.getByRole("dialog", { name: /Mensagens para Colinas/ });
  await expect(msgs.getByText(/^Lida · /)).toBeVisible();
  await expect(msgs.getByText(/confirmação de leitura ligada/)).toBeVisible();
  await expect(msgs.locator('[data-ticks="read"]').first()).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/celular-mensagens-lidas.png` });
  await sql.end();
});

test("print do desktop (só com SHOTS)", async ({ page, context }) => {
  test.skip(!SHOTS, "só para os prints do PR");
  await page.setViewportSize({ width: 1440, height: 900 });
  const sql = await prepara(context, "sent");
  await abre(page);
  await page.screenshot({ path: `${SHOTS}/desktop-enviada.png` });
  await page
    .getByRole("dialog", { name: "Colinas OS" })
    .getByRole("button", { name: /Mensagens ao cliente/ })
    .click();
  await expect(page.getByRole("dialog", { name: /Mensagens para Colinas/ })).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${SHOTS}/desktop-mensagens.png` });
  await sql.end();
});
