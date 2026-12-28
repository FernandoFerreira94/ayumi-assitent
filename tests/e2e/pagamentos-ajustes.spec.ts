import AxeBuilder from "@axe-core/playwright";
import postgres from "postgres";
import { expect, test } from "./fixtures";

/** Abre uma linha das regras (folha) e devolve a folha. */
const rule = async (page: import("@playwright/test").Page, name: RegExp) => {
  await page.getByRole("button", { name }).click();
  return page.getByRole("dialog");
};

test("Pagamentos: Ajustes leva à página nova, regras salvam nas folhas e continuam salvas", async ({ page }) => {
  await page.goto("/ajustes?aba=atendimento");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  await expect(page.getByRole("link", { name: /^Pagamentos/ })).toContainText("Sinal 30%");
  await page.getByRole("link", { name: /^Pagamentos/ }).click();
  await expect(page).toHaveURL(/\/pagamentos\?aba=configurar/);
  await expect(page.getByRole("heading", { level: 1, name: "Pagamentos" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Configurar" })).toHaveAttribute("aria-selected", "true");

  // Padrões: sinal 30%, 24 h (a validade dos pacotes mora em Pacotes)
  const regras = page.getByRole("list", { name: "Regras de pagamento" });
  await expect(regras).toContainText("30%");
  await expect(regras).toContainText("24 h");
  await expect(regras).not.toContainText("Validade dos pacotes");

  let folha = await rule(page, /Sinal sugerido/);
  await expect(folha.getByLabel("Sinal sugerido")).toHaveValue("30");
  await folha.getByLabel("Sinal sugerido").selectOption("50");
  await folha.getByRole("button", { name: "Salvar pagamentos" }).click();
  await expect(page.getByText("Pagamentos salvos")).toBeVisible();
  await expect(folha).toBeHidden();
  await expect(regras).toContainText("50%");

  folha = await rule(page, /Cancelamento e falta/);
  await expect(folha.getByRole("switch", { name: "Cancelou com menos de 24h: você fica com o sinal" })).toBeChecked();
  await expect(folha.getByRole("switch", { name: "Faltou: você fica com o sinal" })).toBeChecked();
  await folha.getByLabel("Antecedência para virar crédito").selectOption("48");
  await expect(folha.getByText("Cancelou com 48 horas ou mais: tudo vira crédito do cliente.")).toBeVisible();
  await folha.getByRole("switch", { name: "Faltou com pacote: perde a sessão" }).click();
  await expect(folha.getByText("A sessão volta para o pacote.")).toBeVisible();
  await folha.getByRole("button", { name: "Salvar pagamentos" }).click();
  await expect(folha).toBeHidden();

  folha = await rule(page, /Chave Pix/);
  await folha.getByLabel("Chave Pix do estabelecimento").fill("salao@pix.com");
  await folha.getByRole("button", { name: "Salvar pagamentos" }).click();
  await expect(folha).toBeHidden();

  // Salvar uma parte não apaga as outras
  await page.reload();
  await expect(regras).toContainText("50%");
  await expect(regras).toContainText("48 h");
  await expect(regras).toContainText("Cadastrada");
  folha = await rule(page, /Cancelamento e falta/);
  await expect(folha.getByRole("switch", { name: "Faltou com pacote: perde a sessão" })).not.toBeChecked();
  await expect(folha.getByRole("switch", { name: "Faltou: você fica com o sinal" })).toBeChecked();
  await page.keyboard.press("Escape");

  // Movimentos: mês vazio explica o que vai aparecer
  await page.getByRole("tab", { name: "Movimentos" }).click();
  await expect(page).toHaveURL(/\/pagamentos$/);
  await expect(page.getByText("Nenhum pagamento neste mês")).toBeVisible();

  const a11y = await new AxeBuilder({ page }).include("main").analyze();
  expect(a11y.violations.filter((v) => v.impact === "critical" || v.impact === "serious")).toEqual([]);
});

test("Pagamentos: extrato do mês com total, filtro e detalhe em folha", async ({ page }) => {
  await page.goto("/pagamentos");
  // O estabelecimento desta sessão, achado pelo token do cookie (testes rodam em paralelo)
  const cookie = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token")!;
  const token = decodeURIComponent(cookie.value).split(".")[0]!;
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [{ id: T }] = await sql`select m.tenant_id as id from session s join memberships m on m.user_id = s."userId"
    where s.token = ${token}`;
  const [{ id: cli }] =
    await sql`insert into clients (tenant_id,name,phone_e164) values (${T},'Ana Pagante','+5511955550001') returning id`;
  const [{ id: svc }] =
    await sql`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Escova',60,10000) returning id`;
  const start = new Date(Date.now() + 2 * 86_400_000);
  const [{ id: a }] = await sql`insert into appointments (tenant_id,client_id,service_id,price_cents,starts_at,ends_at,status,deposit_requested_cents)
    values (${T},${cli},${svc},10000,${start},${new Date(start.getTime() + 3600_000)},'confirmed',3000) returning id`;
  await sql`insert into client_ledger (tenant_id,client_id,appointment_id,kind,amount_cents,method,reason)
    values (${T},${cli},${a},'payment',3000,'pix','Sinal recebido')`;
  await sql.end();

  await page.reload();
  const resumo = page.getByRole("region", { name: "Resumo do mês" });
  await expect(resumo).toContainText(/R\$\s30,00/);
  await expect(resumo).toContainText("1 pagamento");
  await page.getByRole("button", { name: "Estornos" }).click();
  await expect(page.getByText("Nada aqui neste mês")).toBeVisible();
  await page.getByRole("button", { name: /^Pagos/ }).click();
  await page.getByRole("button", { name: /Ana Pagante, Sinal do horário/ }).click();
  const folha = page.getByRole("dialog", { name: "Ana Pagante" });
  await expect(folha).toContainText("Escova");
  await expect(folha).toContainText(/Falta no dia\s*R\$\s70,00/);
  await expect(folha.getByRole("link", { name: "Ver o horário" })).toHaveAttribute("href", /\/agenda\?d=\d{4}-\d{2}-\d{2}/);
});
