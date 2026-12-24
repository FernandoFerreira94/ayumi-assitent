import type { Page } from "@playwright/test";
import postgres from "postgres";
import { expect, test } from "./fixtures";

/** O alerta só aparece em estúdio com 7 dias ou mais. */
async function envelhece(page: Page) {
  const cookie = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token")!;
  const token = decodeURIComponent(cookie.value).split(".")[0]!;
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update tenants set created_at = now() - interval '8 days'
    where id in (select m.tenant_id from memberships m join session s on s."userId" = m.user_id where s.token = ${token})`;
  await sql.end();
}

const pergunta = (page: Page) => page.getByRole("dialog", { name: "Quer dar sua opinião sobre o Bubbly?" });

test("Painel pergunta num alerta, abre as perguntas e agradece", async ({ page }) => {
  await envelhece(page);
  await page.goto("/agenda");
  await expect(pergunta(page)).toBeVisible();
  await expect(page.getByLabel("O que está faltando?")).toHaveCount(0);
  await pergunta(page).getByRole("button", { name: "Dar minha opinião" }).click();
  const form = page.getByRole("dialog", { name: "Como está sendo usar o Bubbly?" });
  await form.getByText("9", { exact: true }).click();
  await form.getByRole("button", { name: "Enviar" }).click();
  await expect(page.getByText("Obrigada pelo retorno!")).toBeVisible();
  await expect(form).toHaveCount(0);
});

test("Agora não fecha o alerta e ele não volta", async ({ page }) => {
  await envelhece(page);
  await page.goto("/agenda");
  const gravou = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/agenda"));
  await pergunta(page).getByRole("button", { name: "Agora não" }).click();
  await gravou;
  await page.reload();
  await expect(page.getByRole("button", { name: /Toque para fechar/ })).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(pergunta(page)).toHaveCount(0);
});
