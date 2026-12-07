import postgres from "postgres";
import { expect, test } from "./fixtures";
import { preencheAgendar } from "./agendar";
import { addDays, todayStr } from "../../src/lib/dates";

// Sinal pedido e não pago: na folha "Mensagens ao cliente" o 1º aviso vira "Cobrar sinal" com a prévia do aviso
// de sinal pendente (sem "Passando para lembrar" e sem 1/2/3). PRINTS_DIR salva os prints da folha.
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
