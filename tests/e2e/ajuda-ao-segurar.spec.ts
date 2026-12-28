import type { BrowserContext, Locator, Page } from "@playwright/test";
import postgres from "postgres";
import { expect, test } from "./fixtures";
import { semWebGL2 } from "./sem-webgl2";
import { addDays, todayStr } from "../../src/lib/dates";

const DIA = addDays(todayStr(), 2);

/** Um horário pronto no estabelecimento desta sessão, direto no banco. */
async function horario(context: BrowserContext) {
  const cookie = (await context.cookies()).find((c) => c.name === "better-auth.session_token")!;
  const token = decodeURIComponent(cookie.value).split(".")[0]!;
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [{ tenant_id: t }] = await sql`select m.tenant_id from memberships m join session s on s."userId" = m.user_id where s.token = ${token}`;
  const [s] = await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${t}, 'Escova', 60, 8000) returning id`;
  const [c] = await sql`insert into clients (tenant_id, name, phone_e164) values (${t}, 'Ana Lima', '+5511987650000') returning id`;
  await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
    values (${t}, ${c!.id}, ${s!.id}, ${`${DIA}T09:00:00-03:00`}, ${`${DIA}T10:00:00-03:00`}, 8000, 'pending_confirmation')`;
  await sql.end();
}

async function segura(page: Page, alvo: Locator) {
  await alvo.scrollIntoViewIfNeeded();
  // A folha sobe animando: esperar ela parar antes de apertar
  await alvo.click({ trial: true });
  const caixa = (await alvo.boundingBox())!;
  await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(700);
  await page.mouse.up();
}

test("segurar uma ação na folha do horário explica e não executa", async ({ page, context }) => {
  await semWebGL2(context);
  await horario(context);
  await page.goto(`/calendario?d=${DIA}`);
  await page.getByRole("button", { name: /Ana Lima, Escova, 09:00/ }).click();

  const ajuda = page.getByRole("dialog", { name: "Cancelar horário" });
  const cancelar = page.getByRole("button", { name: "Cancelar", exact: true });
  await segura(page, cancelar);
  await expect(ajuda).toBeVisible();
  await page.screenshot({ path: `test-results/ajuda-${test.info().project.name}.png` });
  await ajuda.getByRole("button", { name: "Entendi" }).click();
  await expect(ajuda).toBeHidden();
  await expect(cancelar).toBeVisible();

  // Toque fora e Esc fecham só a explicação; a folha do horário continua
  await segura(page, cancelar);
  await page.mouse.click(10, 10);
  await expect(ajuda).toBeHidden();
  await segura(page, cancelar);
  await page.keyboard.press("Escape");
  await expect(ajuda).toBeHidden();
  await expect(cancelar).toBeVisible();

  // Toque curto continua fazendo a ação
  await cancelar.click();
  await expect(page.getByRole("alertdialog").getByText("O horário fica livre.")).toBeVisible();
});
