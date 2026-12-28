import postgres from "postgres";
import { expect, test } from "./fixtures";
import { confirmaAgendamento } from "./agendar";

// O sino calcula os horários abertos na hora de renderizar (matchWaitlist); por isso o teste não precisa do worker:
// basta a entrada estar na lista e o estúdio ter horário livre nos próximos 7 dias.
test("lista de espera: aviso no sino, Agendar, salvar e a linha some da ficha", async ({ page }) => {
  test.setTimeout(90_000);
  const nome = `Lia Espera ${Date.now() % 100000}`;

  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Corte espera");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("50,00");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();

  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome").fill(nome);
  await page.getByLabel("WhatsApp").fill("11987659999");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();

  // Entrada "qualquer dia, qualquer turno" direto no banco _test (a folha de entrada é coberta pelo teste de banco)
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    const [c] = await sql`select id, tenant_id from clients where name = ${nome}`;
    const [s] = await sql`select id from services where tenant_id = ${c.tenant_id} and name = 'Corte espera'`;
    await sql`insert into waitlist_entries (tenant_id, client_id, service_ids, expires_at)
      values (${c.tenant_id}, ${c.id}, ${[s.id]}::uuid[], now() + interval '30 days')`;
  } finally {
    await sql.end();
  }

  await page.goto("/clientes");
  const sino = page.getByRole("dialog", { name: "Notificações" });
  // O sino provisório troca pelo definitivo quando os avisos chegam: o toque dado no meio da troca se perde
  await expect(async () => {
    await page.getByRole("button", { name: /^Notificações/ }).click({ timeout: 1000 });
    await expect(sino).toBeVisible({ timeout: 1000 });
  }).toPass();
  await expect(sino.getByText(/^Abriu /).first()).toBeVisible();
  await sino.getByRole("button", { name: /^Abriu / }).first().click();
  await sino.getByRole("button", { name: "Agendar" }).first().click();

  // Cliente, serviço e horário já vêm do aviso: cai direto no "Tudo certo?"
  const folha = page.getByRole("dialog", { name: "Novo agendamento" });
  await expect(folha.getByRole("heading", { name: "Tudo certo?" })).toBeVisible();
  await confirmaAgendamento(page);
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();

  // A entrada saiu da fila: a ficha troca "Tirar da lista" por "Colocar na lista" (a linha "Lista de espera"
  // continua na ficha desde o #405, oferecendo entrar de novo)
  await page.goto("/clientes");
  await page.getByRole("button", { name: new RegExp(nome) }).first().click();
  await expect(page.getByText(nome).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Colocar na lista" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tirar da lista" })).toHaveCount(0);
});
