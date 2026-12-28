import postgres from "postgres";
import { expect, test } from "./fixtures";

/** Troca o plano da conta logada como o admin faz: guarda o de antes. */
async function trocar(token: string, antes: string, agora: "individual" | "empresa") {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update tenants set plan = ${agora}, plan_before = ${antes}
    where id in (select m.tenant_id from memberships m join session s on s."userId" = m.user_id where s.token = ${token})`;
  await sql.end();
}

test("depois da troca, avisa o que ganhou e o que perdeu, uma vez", async ({ page, context }) => {
  const token = decodeURIComponent(
    (await context.cookies()).find((c) => c.name === "better-auth.session_token")!.value,
  ).split(".")[0]!;

  await trocar(token, "gratis:individual", "empresa");
  await page.goto("/agenda");
  const ganhou = page.getByRole("dialog", { name: "Seu plano agora é o Empresa" });
  await expect(ganhou).toBeVisible({ timeout: 15_000 });
  await expect(ganhou.getByText("Uma agenda para cada profissional")).toBeVisible();
  const gravou = page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes("/agenda"));
  await ganhou.getByRole("button", { name: "Entendi" }).click();
  await gravou;
  await page.reload();
  await expect(page.locator("main:visible").first()).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(3000); // mais que a espera do aviso (SHOW_EVERY_MS)
  await expect(ganhou).toHaveCount(0);

  await trocar(token, "gratis:empresa", "individual");
  await page.goto("/agenda");
  const perdeu = page.getByRole("dialog", { name: "Seu plano agora é o Individual" });
  await expect(perdeu).toBeVisible({ timeout: 15_000 });
  await expect(perdeu.getByRole("list", { name: "O que saiu" })).toContainText("Comissão e fechamento da equipe");
});
