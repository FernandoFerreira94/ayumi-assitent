import postgres from "postgres";
import { addDays, todayStr } from "../../src/lib/dates";
import { expect, test } from "./fixtures";
import { entrarComo, salaoComBia } from "./salao";

/* Pagamentos > Equipe: ajuste, dois toques em "Pagar", Pix copia e cola e a linha indo para "Pagos"; e o aluguel. */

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

test("aluguel: ela cadastra o Pix, o sinal sai com a chave dela, o salão não lista o valor e ela paga o aluguel", async ({
  page,
  browser,
}) => {
  test.slow();
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome, tid, bia: elis } = await salaoComBia(page, sql, "19");
  await sql`insert into tenant_features (tenant_id, commission_enabled) values (${tid}, true)
    on conflict (tenant_id) do update set commission_enabled = true`;
  await sql`update tenants set pix_key = 'salao@e2e.test', deposit_mode = 'pix_key' where id = ${tid}`;
  await sql`update professionals set bond = 'rent', rent_cents = 15000, rent_period = 'week', payroll_period = 'weekly',
    payout_to = 'professional', terms_saved_at = now() where id = ${elis}`;

  // Semana passada com atendimento (aluguel devido); hoje ela recebeu; amanhã há um sinal pedido
  const hoje = todayStr();
  const [{ id: svc }] = await sql`select id from services where tenant_id = ${tid} limit 1`;
  const [{ id: cli }] = await sql`select id from clients where tenant_id = ${tid} and name = 'Cliente da Bia'`;
  const marca = async (cliente: string, dia: string, status: string, sinal: number | null) =>
    (
      await sql`insert into appointments
        (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status, deposit_requested_cents)
      values (${tid}, ${cliente}, ${svc}, ${elis}, ${dia + "T10:00:00-03:00"}, ${dia + "T10:50:00-03:00"}, 8000, ${status}, ${sinal})
      returning id`
    )[0]!.id as string;
  await marca(cli, addDays(hoje, -7), "done", null);
  const [{ id: nova }] = await sql`insert into clients (tenant_id, name, phone_e164)
    values (${tid}, 'Nina Sinal', ${"+55117" + String(Date.now()).slice(-8)}) returning id`;
  const amanha = addDays(hoje, 1);
  await marca(nova, amanha, "pending_confirmation", 2000);

  // Ela cadastra o próprio Pix em Meus números
  const ctx = await entrarComo(browser, sql, tid, "professional", elis, nome);
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
  const dela = await ctx.newPage();
  await dela.goto("/meus-numeros");
  const meus = dela.getByRole("region", { name: "Meus recebimentos" });
  const folha = dela.getByRole("dialog", { name: "Seu Pix para o sinal" });
  await expect(async () => {
    await meus.getByRole("button", { name: /Seu Pix para o sinal/ }).click({ timeout: 1000 });
    await expect(folha).toBeVisible({ timeout: 1000 });
  }).toPass();
  await folha.getByLabel("Chave Pix").fill("elis@e2e.test");
  await folha.getByRole("button", { name: "Salvar" }).click();
  await expect(dela.getByText("Pix salvo")).toBeVisible();
  await expect(meus).toContainText("e•••@e2e.test");

  // O sinal do atendimento dela sai com a chave dela
  await page.goto(`/calendario?d=${amanha}`);
  await page.getByRole("button", { name: /Nina Sinal/ }).click();
  await page.getByRole("button", { name: /Mensagens ao cliente/ }).click();
  const msgs = page.getByRole("dialog", { name: "Mensagens para Nina" });
  await msgs.getByRole("button", { name: "Ver mensagem" }).last().click();
  await expect(msgs.getByText(/elis@e2e\.test/)).toBeVisible();
  await expect(msgs.getByText(/salao@e2e\.test/)).toHaveCount(0);

  // Recebido por ela hoje: a agenda mostra pago, o Movimentos do salão não lista
  // Sem filtrar por status: depois das 11h o app pode já ter concluído o atendimento (e lançado o pagamento)
  const [{ id: hojeId }] = await sql`update appointments set paid_at = now(), payment_method = 'pix'
    where professional_id = ${elis} and client_id = ${cli} and starts_at >= ${hoje + "T00:00:00-03:00"} returning id`;
  await sql`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions, method, payee)
    select ${tid}, ${cli}, ${hojeId}, 'payment', 8000, 0, 'pix', 'professional'
    where not exists (select 1 from client_ledger where appointment_id = ${hojeId} and kind = 'payment')`;
  await page.goto(`/calendario?d=${hoje}`);
  // No celular, "Todos" é a lista do dia, sem selo de pagamento: o selo está na linha do dia dela
  const chip = page.getByRole("group", { name: "Agenda de qual profissional" }).getByRole("button", { name: nome });
  await expect(async () => {
    await chip.click({ timeout: 1000 });
    await expect(chip).toHaveAttribute("aria-pressed", "true", { timeout: 1000 });
  }).toPass();
  await expect(page.getByRole("button", { name: /Cliente da Bia.*pago/i })).toBeVisible();
  await page.goto("/pagamentos");
  await expect(page.getByRole("navigation", { name: "Salão ou Equipe" })).toBeVisible();
  await expect(page.getByText("Cliente da Bia")).toHaveCount(0);

  // Semana fechada: a dona vê "A receber R$ 150" e fecha o período
  await page.goto("/pagamentos?aba=equipe");
  const linha = page.getByRole("list", { name: "Próximos pagamentos" }).getByRole("button", { name: new RegExp(nome) });
  await expect(linha).toContainText(/R\$\s150/);
  await expect(linha).toContainText("A receber");
  await linha.click();
  await page.getByRole("dialog", { name: `Receber de ${nome}` }).getByRole("button", { name: /^Receber R\$\s150/ }).click();
  await expect(page.getByText("Período fechado")).toBeVisible();

  // Ela vê o que recebeu e copia o Pix do salão com o valor
  await dela.reload();
  await expect(meus).toContainText(/Recebido de clientes[^R]*R\$\s80/);
  await expect(meus).toContainText("A pagar");
  await meus.getByRole("button", { name: /Copiar Pix do salão \(R\$\s150\)/ }).click();
  await expect(dela.getByText("Pix copiado")).toBeVisible();
  const codigo = await dela.evaluate(() => navigator.clipboard.readText());
  expect(codigo).toContain("000201");
  expect(codigo).toContain("salao@e2e.test");
  expect(codigo).toContain("5406150.00");

  await ctx.close();
  await sql.end();
});
