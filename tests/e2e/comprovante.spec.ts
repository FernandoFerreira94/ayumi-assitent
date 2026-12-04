import type { BrowserContext } from "@playwright/test";
import postgres from "postgres";
import { expect, test } from "./fixtures";

/** Prints para a prancha/PR: SHOTS=<pasta> pnpm test:e2e tests/e2e/comprovante.spec.ts */
const SHOTS = process.env.SHOTS;

async function tenantOf(cookies: { name: string; value: string }[]) {
  const token = decodeURIComponent(cookies.find((c) => c.name === "better-auth.session_token")!.value).split(".")[0];
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [{ tenant_id }] = await sql`select m.tenant_id from session s join memberships m on m.user_id = s."userId"
    where s.token = ${token}`;
  return { sql, tid: tenant_id as string };
}

/** Um comprovante de Pix de mentira, desenhado no navegador (só para o teste/print). */
async function receipt(context: BrowserContext, valor: string) {
  const p = await context.newPage();
  await p.setContent(`<div id="r" style="width:300px;padding:18px;font:15px sans-serif;background:#fff;color:#111">
    <div style="background:#1f7a4d;color:#fff;border-radius:8px;padding:8px 12px;font-weight:700">Pix enviado</div>
    <p style="margin:12px 0 2px;color:#555">Valor</p><div style="font-size:28px;font-weight:700">${valor}</div>
    <p style="color:#555">Para: Estúdio E2E<br>03/12/2026 · 10:04<br>ID E0000000000000000001</p></div>`);
  const png = await p.locator("#r").screenshot();
  await p.close();
  return png;
}

async function prepara(context: BrowserContext, status: "short" | "unreadable") {
  const { sql, tid } = await tenantOf(await context.cookies());
  await sql`update tenants set pix_key = 'pix@estudio.com' where id = ${tid}`;
  const [{ id: cid }] =
    await sql`insert into clients (tenant_id,name,phone_e164) values (${tid},'Maria Souza','+5511987650007') returning id`;
  const [{ id: sid }] =
    await sql`insert into services (tenant_id,name,duration_min,price_cents) values (${tid},'Unhas',60,10000) returning id`;
  const starts = new Date(Date.now() + 2 * 86_400_000);
  const [{ id: aid }] = await sql`insert into appointments
    (tenant_id,client_id,service_id,starts_at,ends_at,price_cents,status,deposit_requested_cents)
    values (${tid},${cid},${sid},${starts},${new Date(starts.getTime() + 3_600_000)},10000,'pending_confirmation',3000)
    returning id`;
  const png = await receipt(context, status === "short" ? "R$ 15,00" : "R$ ???");
  await sql`insert into deposit_proofs (tenant_id,client_id,appointment_id,mime,image,status,reason,amount_cents)
    values (${tid},${cid},${aid},'image/png',${png},${status},${status === "short" ? null : "low_confidence"},
    ${status === "short" ? 1500 : null})`;
  return { sql, aid };
}

test("pago a menos: alerta ao abrir o app, ver comprovante, prévia da diferença e decidir depois", async ({
  page,
  context,
}) => {
  const { sql } = await prepara(context, "short");
  await page.goto("/agenda");
  const d = page.getByRole("dialog", { name: "Sinal pago a menos" });
  await expect(d).toBeVisible();
  await expect(d.getByText(/Maria mandou um comprovante de/)).toBeVisible();
  await expect(d.getByRole("button", { name: /Aceitar R\$\s15,00/ })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/1-pago-a-menos.png` });
  await d.getByRole("button", { name: "Ver comprovante" }).click();
  const img = d.getByRole("img", { name: "Comprovante enviado por Maria" });
  await expect(img).toBeVisible();
  // A imagem veio mesmo da API (dono do estúdio logado)
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth)).toBeGreaterThan(0);
  await img.scrollIntoViewIfNeeded();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/2-ver-comprovante.png` });
  await d.getByRole("button", { name: "Esconder comprovante" }).click();
  await d.getByRole("button", { name: "Pedir a diferença" }).click();
  await expect(d.getByText(/do seu sinal/)).toBeVisible();
  await expect(d.getByRole("button", { name: "Enviar para Maria" })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/3-pedir-diferenca.png` });
  await d.getByRole("button", { name: "Voltar" }).click();
  await d.getByRole("button", { name: "Decidir depois" }).click();
  await expect(d).toBeHidden();
  // Adiado: não volta enquanto o app está aberto
  await page.reload();
  await expect(page.getByRole("heading", { name: "Sinal pago a menos" })).toHaveCount(0);
  await sql.end();
});

test("não deu para ler: marcar sinal recebido confirma o horário", async ({ page, context }) => {
  const { sql, aid } = await prepara(context, "unreadable");
  await page.goto("/agenda");
  const d = page.getByRole("dialog", { name: "Comprovante para conferir" });
  await expect(d).toBeVisible();
  await expect(d.getByText(/a imagem não está nítida o bastante/)).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/4-nao-deu-para-ler.png` });
  await d.getByRole("button", { name: /Marcar sinal de R\$\s30,00 recebido/ }).click();
  await expect(page.getByText("Sinal confirmado")).toBeVisible();
  await expect(d).toBeHidden();
  await expect
    .poll(async () => (await sql`select status from appointments where id = ${aid}`)[0].status)
    .toBe("confirmed");
  await sql.end();
});
