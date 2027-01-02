import type { Page } from "@playwright/test";
import postgres from "postgres";
import { expect, test } from "./fixtures";

// Aba laranja, folha que nasce do item e o Desfazer no balão
const UID = "e2e-duet-folhas";

async function pendencia() {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    const [m] = await sql`select tenant_id from memberships where user_id = ${UID}`;
    const T = m!.tenant_id as string;
    const [s] = await sql`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    const [c] = await sql`insert into clients (tenant_id,name) values (${T},'Bruna Reis') returning id`;
    const em = (h: number) => new Date(Date.now() + h * 3_600_000);
    await sql`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,blocked_until,price_cents,status)
      values (${T},${c!.id},${s!.id},${em(50)},${em(51)},${em(51)},8000,'reschedule_requested')`;
  } finally {
    await sql.end();
  }
}

test.use({ conta: UID });
test.beforeEach(({ context }) =>
  context.addInitScript(() => localStorage.setItem("mimo:install-nudge", new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date()))),
);

const gaveta = (p: Page) => p.getByRole("dialog", { name: "Pendências e próximos" });

test("a aba laranja traz as pendências e os próximos, e Esc devolve o foco a ela", async ({ page }) => {
  await pendencia();
  await page.goto("/clientes");
  const aba = page.getByRole("button", { name: "Abrir pendências (1)" });
  await aba.click();
  await expect(gaveta(page).getByText("Bruna Reis").first()).toBeVisible();
  await gaveta(page).getByRole("tab", { name: "Próximos" }).click();
  await expect(gaveta(page).getByRole("tab", { name: /^Hoje/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(gaveta(page)).toBeHidden();
  await expect(aba).toBeFocused();
  // Dentro de uma tela que não é da barra ela não aparece
  await page.goto("/servicos");
  await expect(page.getByTestId("duet-barra")).toBeVisible();
  await expect(aba).toHaveCount(0);
});

test("a folha nasce do item tocado e fecha", async ({ page }) => {
  await pendencia();
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Criar", exact: true }).click();
  await page.getByRole("group", { name: "Criar" }).getByRole("button", { name: "Lançar despesa" }).click();
  const folha = page.locator("[data-vaul-drawer]");
  await expect(folha).toHaveAttribute("data-nasce", "");
  await expect(folha).toBeInViewport();
  await page.keyboard.press("Escape");
  await expect(folha).toHaveCount(0);
});
