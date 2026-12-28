import { expect as baseExpect } from "@playwright/test";
import postgres from "postgres";
import { test } from "./fixtures";

const expect = baseExpect.configure({ timeout: 15_000 });
// Individual é o único plano que tem a Agenda automática nesta fase
test.use({ plano: "individual" });

const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
test.afterAll(async () => {
  await sql.end();
});

test("liga a IA em Ajustes depois que a conta é liberada", async ({ page }) => {
  await page.goto("/ajustes?aba=atendimento");
  await expect(page.getByRole("link", { name: /Agenda automática/ })).toHaveCount(0);

  const user = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token")!;
  const token = decodeURIComponent(user.value).split(".")[0]!;
  const [{ tenant_id: tid }] = await sql`select m.tenant_id from memberships m join session s on s."userId" = m.user_id where s.token = ${token}`;
  await sql`update tenants set addon_agenda_automatica = true, whatsapp_instance = ${"e2e-ia-" + tid} where id = ${tid}`;

  await page.goto("/ajustes?aba=atendimento");
  await page.getByRole("link", { name: /Agenda automática/ }).click();
  const main = page.getByRole("switch", { name: "A IA atende no WhatsApp" });
  await expect(main).toHaveAttribute("aria-checked", "false");
  await main.click();
  await expect.poll(async () => (await sql`select enabled from ai_agent_config where tenant_id = ${tid}`)[0]?.enabled).toBe(true);
  await page.reload();
  await expect(main).toHaveAttribute("aria-checked", "true");
});
