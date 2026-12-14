import postgres from "postgres";
import { addDays, todayStr } from "../../src/lib/dates";
import { expect, test } from "./fixtures";
import { salaoComBia } from "./salao";

/* Pagamentos > Equipe: ajuste, dois toques em "Pagar", Pix copia e cola e a linha indo para "Pagos". */

test("dona ajusta, paga a Bia pela aba Equipe, copia o Pix e a linha vai para os pagos do mês", async ({ page, context }) => {
  test.slow();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome, tid, bia } = await salaoComBia(page, sql, "18");
  await sql`insert into tenant_features (tenant_id, commission_enabled) values (${tid}, true)
    on conflict (tenant_id) do update set commission_enabled = true`;
  await sql`update professionals set bond = 'employee', commission_pct = 40, terms_saved_at = now(),
    payroll_period = 'semimonthly', payout_method = 'pix', payout_details = 'bia@e2e.test' where id = ${bia}`;

  // Um período já terminado, depois de um fechamento antigo
  const hoje = todayStr();
  const ultimoFechado = addDays(hoje, -40);
  const dia = addDays(ultimoFechado, 1);
  await sql`insert into payroll_closings (tenant_id, professional_id, period_start, period_end, closed_by)
    values (${tid}, ${bia}, ${addDays(ultimoFechado, -14)}, ${ultimoFechado}, 'e2e')`;
  const [{ id: svc }] = await sql`select id from services where tenant_id = ${tid} limit 1`;
  const [{ id: cli }] = await sql`select id from clients where tenant_id = ${tid} limit 1`;
  const [{ id: atend }] = await sql`insert into appointments
      (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
    values (${tid}, ${cli}, ${svc}, ${bia}, ${dia + "T10:00:00-03:00"}, ${dia + "T11:00:00-03:00"}, 10000, 'done')
    returning id`;
  await sql`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions)
    values (${tid}, ${cli}, ${atend}, 'payment', 10000, 0)`;

  await page.goto("/pagamentos");
  await page.getByRole("navigation", { name: "Salão ou Equipe" }).getByRole("link", { name: "Equipe" }).click();
  const proximos = page.getByRole("list", { name: "Próximos pagamentos" });
  await proximos.getByRole("button", { name: new RegExp(nome) }).click();
  const folha = page.getByRole("dialog", { name: `Pagar ${nome}` });

  await folha.getByRole("button", { name: "+ Ajuste" }).click();
  await folha.getByLabel("Valor (R$)").fill("5");
  await folha.getByLabel("Motivo").fill("vale");
  await folha.getByRole("button", { name: "Salvar ajuste" }).click();
  await expect(page.getByText("Ajuste salvo")).toBeVisible();

  await folha.getByRole("button", { name: "Pagar R$ 35" }).dblclick();
  await expect(page.getByText("Período fechado")).toBeVisible();
  await folha.getByRole("button", { name: "Copiar Pix copia e cola" }).click();
  await expect(page.getByText("Pix copiado")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("000201");

  await folha.getByRole("button", { name: "Já paguei: marcar como pago" }).click();
  await page.getByRole("button", { name: "Confirmar pagamento" }).click();
  await expect(page.getByText("Pagamento registrado")).toBeVisible();
  await expect(page.getByRole("list", { name: /^Pagos em / })).toContainText(nome);
  await expect(page.getByText("Nada a pagar agora.")).toBeVisible();

  const linhas = await sql`select l.status, l.total_cents from payroll_lines l where l.tenant_id = ${tid} and l.professional_id = ${bia}`;
  expect([...linhas]).toEqual([{ status: "paid", total_cents: 3500 }]);
  await sql.end();
});
