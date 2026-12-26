import type { Page } from "@playwright/test";
import postgres from "postgres";
import { expect, test } from "./fixtures";
import { confirmaConferencia } from "./conferencia";
import { preencheAgendar } from "./agendar";
import { addDays, todayStr } from "../../src/lib/dates";
import { weekdayOf } from "../../src/features/hours/slots";

/** Primeiro dia útil depois de hoje: o expediente padrão fecha no domingo e a grade do Quando? ficaria vazia. */
function diaUtil(): string {
  let d = addDays(todayStr(), 1);
  while (weekdayOf(d) === 0) d = addDays(d, 1);
  return d;
}

async function prepara(page: Page) {
  await page.goto("/servicos");
  await page.getByRole("button", { name: "Criar serviço" }).click();
  await page.getByRole("dialog").getByRole("textbox", { name: "Nome", exact: true }).fill("Escova");
  await page.getByRole("dialog").getByRole("textbox", { name: /Preço/ }).fill("80,00");
  await page.getByRole("dialog").getByRole("button", { name: "Criar serviço" }).click();
  await expect(page.getByText("Serviço criado")).toBeVisible();
  for (const [nome, tel] of [
    ["Bia Souza", "11987651111"],
    ["Ana Lima", "11987650000"],
  ]) {
    await page.goto("/clientes");
    await page.getByRole("button", { name: "Novo cliente" }).click();
    await page.getByLabel("Nome").fill(nome);
    await page.getByLabel("WhatsApp").fill(tel);
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Cliente cadastrado")).toBeVisible();
  }
}

/** Agenda pela interface; `pedir` pede o sinal ao cliente (o horário fica reservado). */
async function agenda(page: Page, cliente: RegExp, dia: string, hora: string, pedir: boolean) {
  await page.goto(`/calendario?d=${dia}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente, servicos: [/Escova/], hora });
  if (pedir) {
    await page.getByRole("button", { name: /^Sinal/ }).click();
    const s = page.getByRole("dialog", { name: "Sinal" });
    await expect(s.getByRole("button", { name: "Pedir ao cliente" })).toHaveAttribute("aria-pressed", "true");
    await s.getByRole("button", { name: "Pronto" }).click();
  }
  await page.getByRole("button", { name: "Agendar", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();
}

/** Status no banco do agendamento de uma cliente, no estúdio da sessão do teste. */
async function statusDe(page: Page, nome: string): Promise<string[]> {
  const cookie = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token");
  const token = decodeURIComponent(cookie!.value).split(".")[0];
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    const rows = await sql<{ status: string }[]>`
      select a.status from appointments a
      join clients c on c.id = a.client_id
      join memberships m on m.tenant_id = a.tenant_id
      join session s on s."userId" = m.user_id
      where s.token = ${token} and c.name = ${nome}`;
    return rows.map((r) => r.status);
  } finally {
    await sql.end();
  }
}

/** Liga um WhatsApp (nome único por estúdio) ao estúdio da sessão: sem ele a mensagem não sai e o link não agenda. */
async function ligaWhatsapp(page: Page) {
  const cookie = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token");
  const token = decodeURIComponent(cookie!.value).split(".")[0];
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    await sql`
      update tenants set whatsapp_instance = 'reserva-e2e-' || id::text
      where id in (select m.tenant_id from memberships m join session s on s."userId" = m.user_id where s.token = ${token})`;
  } finally {
    await sql.end();
  }
}

/** Novo agendamento da Ana no mesmo dia, parado no Quando? com o chip de 09:00 reservado à vista. */
async function abreQuando(page: Page, dia: string) {
  await page.goto(`/calendario?d=${dia}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  const sheet = await preencheAgendar(page, { cliente: /Ana Lima/, servicos: [/Escova/], ateQuando: true });
  const chip = sheet.getByRole("button", { name: /^09:00\s*Reservado/ });
  await expect(chip).toBeVisible();
  return { sheet, chip };
}

test("horário reservado aparece no Quando? e Manter a reserva volta ao passo", async ({ page }) => {
  test.setTimeout(90_000);
  await prepara(page);
  const dia = diaUtil();
  await agenda(page, /Bia Souza/, dia, "09:00", true);

  const { sheet, chip } = await abreQuando(page, dia);
  await chip.click();
  const aviso = page.getByRole("dialog", { name: /Horário reservado para Bia/ });
  await expect(aviso).toBeVisible();
  await expect(aviso.getByText(/Sinal R\$\s?\d/)).toBeVisible();
  await aviso.getByRole("button", { name: "Manter a reserva" }).click();

  await expect(aviso).toBeHidden();
  await expect(sheet.getByRole("heading", { name: "Quando?" })).toBeVisible();
  expect(await statusDe(page, "Bia Souza")).toEqual(["pending_confirmation"]);
});

test("Cancelar reserva e agendar: sem avisar, a Ana ocupa o horário e a reserva da Bia sai cancelada", async ({ page }) => {
  test.setTimeout(90_000);
  await prepara(page);
  const dia = diaUtil();
  await agenda(page, /Bia Souza/, dia, "09:00", true);

  const { sheet, chip } = await abreQuando(page, dia);
  await chip.click();
  const aviso = page.getByRole("dialog", { name: /Horário reservado para Bia/ });
  await aviso.getByRole("button", { name: "Cancelar reserva e agendar" }).click();
  // A Bia tem WhatsApp: pergunta se avisa; aqui não avisa
  await expect(aviso.getByText("Avisar Bia no WhatsApp?")).toBeVisible();
  await aviso.getByRole("button", { name: "Cancelar reserva e agendar" }).click();

  await expect(sheet.getByRole("heading", { name: "Tudo certo?" })).toBeVisible();
  await page.getByRole("button", { name: "Agendar", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();

  expect(await statusDe(page, "Bia Souza")).toEqual(["cancelled"]);
  expect(await statusDe(page, "Ana Lima")).toEqual(["pending_confirmation"]);
});

test("arrastar (setas) outro atendimento para cima da reserva abre o aviso; Manter devolve o bloco", async ({ page }) => {
  test.setTimeout(90_000);
  await prepara(page);
  const dia = diaUtil();
  await agenda(page, /Bia Souza/, dia, "09:00", true);
  await agenda(page, /Ana Lima/, dia, "10:00", false);

  await page.goto(`/calendario?d=${dia}`);
  const bloco = page.getByRole("button", { name: /Ana Lima, Escova, 10:00/ });
  await bloco.focus();
  // 15 min para cima encosta na reserva das 09:00 às 10:00: o bloco não fica vermelho, o servidor é quem decide
  await page.keyboard.press("ArrowUp");
  await confirmaConferencia(page, "Remarcar", page.getByRole("alertdialog", { name: "Remarcar para este horário?" }));

  const aviso = page.getByRole("dialog", { name: /Horário reservado para Bia/ });
  await expect(aviso).toBeVisible();
  await aviso.getByRole("button", { name: "Manter a reserva" }).click();

  await expect(page.getByRole("button", { name: /Ana Lima, Escova, 10:00/ })).toBeVisible();
  expect(await statusDe(page, "Bia Souza")).toEqual(["pending_confirmation"]);
});

/** Dia (AAAA-MM-DD) como o chip do seletor mostra: "Qua, 09/12". Só dia/mês, sem depender do dia da semana. */
const diaMes = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;

test("link agendado: o cartão mostra 'Link sai ...' e Mudar dia grava a nova data", async ({ page }) => {
  test.setTimeout(120_000);
  await prepara(page);
  await ligaWhatsapp(page);
  // Horário a 5 dias: sobram dias antes dele para escolher quando o link sai
  let dia = addDays(todayStr(), 5);
  while (weekdayOf(dia) === 0) dia = addDays(dia, 1);
  const primeiro = addDays(todayStr(), 1);
  const segundo = addDays(todayStr(), 2);

  await page.goto(`/calendario?d=${dia}`);
  await page.getByRole("button", { name: "Agendar", exact: true }).first().click();
  await preencheAgendar(page, { cliente: /Bia Souza/, servicos: [/Escova/], hora: "09:00" });
  await page.getByRole("button", { name: /^Sinal/ }).click();
  const sinal = page.getByRole("dialog", { name: "Sinal" });
  await sinal.getByRole("button", { name: "Escolher dia" }).click();
  await sinal.getByRole("group", { name: "Dia do link" }).getByRole("button", { name: new RegExp(diaMes(primeiro)) }).click();
  await sinal.getByRole("button", { name: "Pronto" }).click();
  await page.getByRole("button", { name: "Agendar", exact: true }).last().click();
  await expect(page.getByRole("heading", { name: /Agendado/ })).toBeVisible();
  await page.getByRole("button", { name: "Fechar" }).click();

  await page.goto(`/calendario?d=${dia}`);
  await page.getByRole("button", { name: /Bia Souza/ }).click();
  const linha = page.getByRole("region", { name: "Link do sinal agendado" });
  await expect(linha.getByText(new RegExp(`Link sai .*${Number(primeiro.slice(8))}/${primeiro.slice(5, 7)} às [0-9]{1,2}:00`))).toBeVisible();
  await expect(linha.getByRole("button", { name: "Mandar agora" })).toBeVisible();

  await linha.getByRole("button", { name: "Mudar dia" }).click();
  // O seletor do cartão escreve o dia sem zero à esquerda ("qua, 9/12"), diferente do chip do agendar
  const chipSegundo = new RegExp(`${Number(segundo.slice(8))}/${segundo.slice(5, 7)}`);
  await linha.getByRole("group", { name: "Dia do link" }).getByRole("button", { name: chipSegundo }).click();
  await linha.getByRole("button", { name: "Salvar" }).click();
  await expect(linha.getByText(new RegExp(`Link sai .*${Number(segundo.slice(8))}/${segundo.slice(5, 7)} às [0-9]{1,2}:00`))).toBeVisible();
});
