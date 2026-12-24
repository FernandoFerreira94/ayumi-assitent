import postgres from "postgres";
import { expect, test } from "./fixtures";
import { preencheAgendar } from "./agendar";
import { addDays, todayStr } from "../../src/lib/dates";

// Sinal pedido e não pago: na folha "Mensagens ao cliente" o 1º aviso vira "Cobrar sinal" com a prévia do aviso
// de sinal pendente (sem "Passando para lembrar" e sem pedir confirmação). PRINTS_DIR salva os prints da folha.
test("sinal pendente: o pedido de confirmação vira Cobrar sinal", async ({ page }, info) => {
  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Esmaltação");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("60,00");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome").fill("Ana Paula");
  await page.getByLabel("WhatsApp").fill("11912340000");
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();

  const day = addDays(todayStr(), 1);
  await page.goto(`/calendario?d=${day}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente: /Ana Paula/, servicos: [/Esmaltação/], hora: "07:30" });
  await page.getByRole("button", { name: "Agendar", exact: true }).last().click();
  await page.getByRole("button", { name: "Fechar" }).click();

  // Sinal de R$ 20 pedido e não pago (o agendar com sinal tem e2e próprio)
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  // (testes em paralelo criam outras "Ana Paula" em outros estabelecimentos: todas recebem o mesmo sinal)
  await sql`update appointments set deposit_requested_cents = 2000
    where client_id in (select id from clients where name = 'Ana Paula')`;
  await sql.end();
  await page.reload();

  await page.getByRole("button", { name: /Ana Paula/ }).click();
  await page.getByRole("button", { name: /Mensagens ao cliente/ }).click();
  const folha = page.getByRole("dialog", { name: "Mensagens para Ana" });
  await expect(folha.getByRole("heading", { name: "Cobrar sinal" })).toBeVisible();
  await expect(folha.getByText(/Horário só reservado: falta o sinal de R\$\s20,00/)).toBeVisible();
  await expect(folha.getByRole("heading", { name: "Pedir confirmação" })).toHaveCount(0);
  await folha.getByRole("button", { name: "Ver mensagem" }).last().click();
  await expect(folha.getByText(/está reservado, mas ainda não foi confirmado/)).toBeVisible();
  await expect(folha.getByText(/Passando para lembrar/)).toHaveCount(0);
  if (process.env.PRINTS_DIR)
    await page.screenshot({ path: `${process.env.PRINTS_DIR}/${info.project.name}-folha-cobrar-sinal.png` });

  await page.keyboard.press("Escape");
  if (process.env.PRINTS_DIR) {
    await page.goto("/ajustes/mensagens");
    await page.getByRole("button", { name: "Editar Sinal pendente" }).click();
    await expect(page.getByText(/falta o sinal de R\$\s36,00/).filter({ visible: true }).first()).toBeVisible();
    await page.screenshot({ path: `${process.env.PRINTS_DIR}/${info.project.name}-central-sinal-pendente.png` });
  }
});

// Pedir sinal depois de agendar: horário sem sinal pedido mostra "Pedir sinal" com a % de Ajustes › Pagamentos e a
// linha da chave Pix. O envio de verdade é coberto em tests/db/request-deposit.test.ts (o e2e não tem WhatsApp falso).
async function agendaSemSinal(page: import("@playwright/test").Page, nome: string, telefone: string) {
  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Alongamento");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("80,00");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
  await page.goto("/clientes");
  await page.getByRole("button", { name: "Novo cliente" }).click();
  await page.getByLabel("Nome").fill(nome);
  await page.getByLabel("WhatsApp").fill(telefone);
  await page.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Cliente cadastrado")).toBeVisible();
  const day = addDays(todayStr(), 2);
  await page.goto(`/calendario?d=${day}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente: new RegExp(nome), servicos: [/Alongamento/], hora: "08:30" });
  await page.getByRole("button", { name: "Agendar", exact: true }).last().click();
  await page.getByRole("button", { name: "Fechar" }).click();
}

test("pedir sinal: aparece com o valor sugerido e diz que a chave Pix está cadastrada", async ({ page }, info) => {
  await agendaSemSinal(page, "Bia Ramos", "11912340011");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update tenants set pix_key = 'bia@pix.com', deposit_mode = 'pix_key', deposit_pct = 30
    where id in (select tenant_id from clients where name = 'Bia Ramos')`;
  await sql.end();
  await page.reload();

  await page.getByRole("button", { name: /Bia Ramos/ }).click();
  await page.getByRole("button", { name: /Mensagens ao cliente/ }).click();
  const folha = page.getByRole("dialog", { name: "Mensagens para Bia" });
  await expect(folha.getByRole("heading", { name: "Pedir sinal" })).toBeVisible();
  await expect(folha.getByLabel("Valor do sinal")).toHaveValue("24,00");
  await expect(folha.getByText("Chave Pix cadastrada")).toBeVisible();
  if (process.env.PRINTS_DIR)
    await page.screenshot({ path: `${process.env.PRINTS_DIR}/${info.project.name}-folha-pedir-sinal.png` });
});

test("pedir sinal: sem chave Pix e sem Mercado Pago fica desabilitado com atalho para cadastrar", async ({ page }) => {
  await agendaSemSinal(page, "Cris Lima", "11912340022");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update tenants set pix_key = null, deposit_mode = 'pix_key'
    where id in (select tenant_id from clients where name = 'Cris Lima')`;
  await sql.end();
  await page.reload();

  await page.getByRole("button", { name: /Cris Lima/ }).click();
  await page.getByRole("button", { name: /Mensagens ao cliente/ }).click();
  const folha = page.getByRole("dialog", { name: "Mensagens para Cris" });
  const bloco = folha.locator("section", { has: page.getByRole("heading", { name: "Pedir sinal" }) });
  await expect(bloco.getByRole("button", { name: "Enviar agora" })).toBeDisabled();
  await expect(bloco.getByText(/Sem chave Pix cadastrada/)).toBeVisible();
  await expect(bloco.getByRole("link", { name: "Cadastrar" })).toHaveAttribute("href", "/pagamentos?aba=configurar");
});

test("pedir sinal: horário já confirmado também oferece, com o mesmo valor sugerido e a linha do Pix", async ({ page }) => {
  await agendaSemSinal(page, "Dani Alves", "11912340033");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update tenants set pix_key = 'dani@pix.com', deposit_mode = 'pix_key', deposit_pct = 30
    where id in (select tenant_id from clients where name = 'Dani Alves')`;
  await sql`update appointments set status = 'confirmed'
    where client_id in (select id from clients where name = 'Dani Alves')`;
  await sql.end();
  await page.reload();

  await page.getByRole("button", { name: /Dani Alves/ }).click();
  await page.getByRole("button", { name: /Mensagens ao cliente/ }).click();
  const folha = page.getByRole("dialog", { name: "Mensagens para Dani" });
  await expect(folha.getByRole("heading", { name: "Lembrete do horário" })).toBeVisible();
  await expect(folha.getByRole("heading", { name: "Pedir sinal" })).toBeVisible();
  await expect(folha.getByLabel("Valor do sinal")).toHaveValue("24,00");
  await expect(folha.getByText("Chave Pix cadastrada")).toBeVisible();
});

test("cobrar sinal: horário confirmado com sinal pedido diz que o horário está confirmado", async ({ page }) => {
  await agendaSemSinal(page, "Edu Prado", "11912340044");
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update tenants set pix_key = 'edu@pix.com', deposit_mode = 'pix_key'
    where id in (select tenant_id from clients where name = 'Edu Prado')`;
  await sql`update appointments set status = 'confirmed', deposit_requested_cents = 2400
    where client_id in (select id from clients where name = 'Edu Prado')`;
  await sql.end();
  await page.reload();

  await page.getByRole("button", { name: /Edu Prado/ }).click();
  await page.getByRole("button", { name: /Mensagens ao cliente/ }).click();
  const folha = page.getByRole("dialog", { name: "Mensagens para Edu" });
  await expect(folha.getByRole("heading", { name: "Cobrar sinal" })).toBeVisible();
  await expect(folha.getByText(/Horário confirmado: falta o sinal de R\$\s24,00/)).toBeVisible();
  await expect(folha.getByRole("heading", { name: "Pedir sinal" })).toHaveCount(0);
  await folha.getByRole("button", { name: "Ver mensagem" }).last().click();
  await expect(folha.getByText(/está confirmado\. Falta só o sinal/)).toBeVisible();
  await expect(folha.getByText(/reservado|liberado/)).toHaveCount(0);
});
