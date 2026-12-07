import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import postgres from "postgres";
import { expect, test } from "./fixtures";

/**
 * Guia "Como configurar o Mercado Pago" em Pagamentos > Configurar (só aparece com MP_ENABLED=true).
 * Prints para o PR: SHOTS=<pasta> MP_ENABLED=true pnpm test:e2e tests/e2e/guia-mercado-pago.spec.ts
 */
const SHOTS = process.env.SHOTS;
test.skip(process.env.MP_ENABLED !== "true", "Mercado Pago desligado neste ambiente");

test("Guia do Mercado Pago: passos, dúvidas e estado de cada passo", async ({ page }, info) => {
  const shot = async (name: string) => {
    if (SHOTS) await page.waitForTimeout(700);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${info.project.name}-${name}.png` });
  };
  await page.goto("/pagamentos?aba=configurar");
  await page.getByRole("button", { name: /Como configurar o Mercado Pago/ }).click();
  const folha = page.getByRole("dialog", { name: "Receber o sinal pelo Mercado Pago" });
  await expect(folha).toBeVisible();
  await expect(folha.getByText("0 de 4 feitos")).toBeVisible();

  // Começa no passo 1 aberto, com o botão para o site do Mercado Pago
  await expect(folha.getByText("Valide sua identidade", { exact: false })).toBeVisible();
  await expect(folha.getByRole("link", { name: "Abrir o Mercado Pago" })).toHaveAttribute("target", "_blank");
  await shot("1-guia-inicio");

  // Passo 2: caminho no app do Mercado Pago
  await folha.getByRole("button", { name: /Cadastrar uma chave Pix/ }).click();
  await expect(folha.getByText("Gerenciar chaves Pix")).toBeVisible();
  await expect(folha.getByText("Valide sua identidade", { exact: false })).toBeHidden();
  await folha.getByRole("button", { name: /Conectar ao Bubbly/ }).click();
  await expect(folha.getByRole("link", { name: "Conectar Mercado Pago" })).toHaveAttribute(
    "href",
    "/api/payments/mercadopago/connect",
  );
  await shot("2-guia-chave-pix");

  await folha.getByText("Quanto o Mercado Pago cobra?").click();
  await expect(folha.getByText("A taxa é do Mercado Pago, não do Bubbly", { exact: false })).toBeVisible();

  const a11y = await new AxeBuilder({ page }).include("[role=dialog]").analyze();
  expect(a11y.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
  await page.keyboard.press("Escape");

  // Conta conectada e um sinal já pago: tudo pronto
  const token = decodeURIComponent(
    (await page.context().cookies()).find((c) => c.name === "better-auth.session_token")!.value,
  ).split(".")[0];
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [{ tenant_id: tid }] = await sql`select m.tenant_id from session s join memberships m on m.user_id = s."userId"
    where s.token = ${token}`;
  await sql`insert into payment_accounts (tenant_id,mp_user_id,access_token,live_mode,expires_at)
    values (${tid},${randomUUID()},'x',true,${new Date(Date.now() + 90 * 86_400_000)})`;
  await page.reload();
  await expect(page.getByRole("button", { name: /Passo a passo e dúvidas/ })).toContainText("2 de 4 feitos");
  await page.getByRole("button", { name: /Passo a passo e dúvidas/ }).click();
  await expect(folha.getByText("Confira no app")).toBeVisible();
  await expect(folha.getByText("Conectado", { exact: true })).toBeVisible();
  await shot("3-guia-conectado");
  await page.keyboard.press("Escape");
  if (SHOTS) {
    // Tela larga: o mesmo guia no painel lateral
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.getByRole("button", { name: /Passo a passo e dúvidas/ }).click();
    await expect(folha).toBeVisible();
    await shot("4-guia-desktop");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 393, height: 852 });
  }

  const [{ id: cid }] =
    await sql`insert into clients (tenant_id,name,phone_e164) values (${tid},'Teste Guia','+5511955550099') returning id`;
  const [{ id: sid }] =
    await sql`insert into services (tenant_id,name,duration_min,price_cents) values (${tid},'Teste',30,100) returning id`;
  const starts = new Date(Date.now() + 3 * 86_400_000);
  const [{ id: aid }] = await sql`insert into appointments
    (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,deposit_requested_cents)
    values (${tid},${cid},${sid},${starts},${new Date(starts.getTime() + 1_800_000)},100,'confirmed',100) returning id`;
  await sql`insert into payments_online (tenant_id,appointment_id,client_id,amount_cents,status,link_token_hash,expires_at,paid_at)
    values (${tid},${aid},${cid},100,'paid',${randomUUID()},${new Date()},${new Date()})`;
  await sql.end();
  await page.reload();
  await expect(page.getByRole("button", { name: /Passo a passo e dúvidas/ })).toContainText("Tudo pronto");
});
