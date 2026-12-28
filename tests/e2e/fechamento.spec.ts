import postgres from "postgres";
import { addDays, todayStr } from "../../src/lib/dates";
import { nextOpenPeriod, periodLabel } from "../../src/features/payroll/period";
import { expect, test } from "./fixtures";
import { entrarComo, salaoComBia } from "./salao";

/* Segmento 2B: a dona paga a quinzena pela aba Equipe, com comprovante; a profissional vê "Recebido" e o recibo; a gerente não vê nada. */

// PNG 1x1: o navegador reduz e reenvia como JPEG, então o comprovante cobre o caminho do canvas também
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

test("dona paga a quinzena pela aba Equipe, com comprovante; a profissional vê Recebido e o recibo; a gerente não vê", async ({
  page,
  browser,
}) => {
  test.slow(); // fluxo longo: três logins, fechamento, pagamento com imagem e recibo (perto de 30 s com 8 workers)
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome, tid, bia } = await salaoComBia(page, sql, "19");

  // Regras da equipe: liga a comissão e escolhe o fechamento Quinzenal
  await page.goto("/equipe?regras=1");
  const comissao = page.getByRole("switch", { name: "Comissão automática" });
  await expect(comissao).toHaveAttribute("aria-checked", "false");
  await comissao.click();
  await expect(comissao).toHaveAttribute("aria-checked", "true");
  await page.getByRole("button", { name: /Fechamento da equipe/ }).click();
  await page.getByRole("radio", { name: /Quinzenal/ }).check();
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect
    .poll(async () => (await sql`select payroll_period from tenant_features where tenant_id = ${tid}`)[0]?.payroll_period)
    .toBe("semimonthly");

  // Equipe: Bia é parceira (salão fica com 30%) e recebe por Pix
  await page.goto("/equipe");
  await page.getByRole("button", { name: new RegExp(nome) }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Editar Vínculo" }).click();
  await sheet.getByRole("radio", { name: /Parceira/ }).check();
  await sheet.getByLabel("Parte do estabelecimento").fill("30");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Vínculo salvo")).toBeVisible();
  await sheet.getByRole("button", { name: "Editar Como recebe" }).click();
  await sheet.getByRole("radio", { name: "Pix", exact: true }).click();
  await sheet.getByLabel("Chave Pix").fill("bia@e2e.test");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  // Voltou ao perfil: o Pix já está gravado
  await expect(sheet.getByRole("list", { name: "Cadastro" })).toBeVisible();
  const [pro] = await sql`select payout_method, payout_details from professionals where id = ${bia}`;
  expect(pro).toMatchObject({ payout_method: "pix", payout_details: "bia@e2e.test" });

  // Um período já terminou: o anterior (vazio) está fechado e o atendimento concluído cai no primeiro dia do seguinte
  const hoje = todayStr();
  const ultimoFechado = addDays(hoje, -40);
  const inicio = addDays(ultimoFechado, 1);
  // Como o app: o período aberto começa no dia seguinte ao último fechado e termina no fim da quinzena
  const periodo = nextOpenPeriod(ultimoFechado, hoje, "semimonthly", null, null);
  expect(periodo.start).toBe(inicio);
  expect(periodo.end < hoje).toBe(true);
  await sql`insert into payroll_closings (tenant_id, period_start, period_end, closed_by)
    values (${tid}, ${addDays(ultimoFechado, -14)}, ${ultimoFechado}, 'e2e')`;
  const [{ id: svc }] = await sql`select id from services where tenant_id = ${tid} limit 1`;
  const [{ id: cli }] = await sql`select id from clients where tenant_id = ${tid} limit 1`;
  const [{ id: atend }] = await sql`insert into appointments
      (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
    values (${tid}, ${cli}, ${svc}, ${bia}, ${inicio + "T10:00:00-03:00"}, ${inicio + "T11:00:00-03:00"}, 10000, 'done')
    returning id`;
  await sql`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions)
    values (${tid}, ${cli}, ${atend}, 'payment', 10000, 0)`;

  // Pagamentos > Equipe (atalho na Gestão): a folha confere, fecha o período e mostra o Pix
  await page.goto("/gestao");
  await page.getByRole("link", { name: /Pagar a equipe/ }).click();
  await expect(page).toHaveURL(/aba=equipe/);
  const proximos = page.getByRole("list", { name: "Próximos pagamentos" });
  await expect(proximos).toContainText(periodLabel(periodo, hoje));
  await proximos.getByRole("button", { name: new RegExp(nome) }).click();
  const folha = page.getByRole("dialog", { name: `Pagar ${nome}` });
  await folha.getByRole("button", { name: "Pagar R$ 70" }).click();
  await expect(page.getByText("Período fechado")).toBeVisible();
  await expect(folha.getByRole("button", { name: "Copiar Pix copia e cola" })).toBeVisible();

  // Marca pago com comprovante
  await folha.getByRole("button", { name: "Já paguei: marcar como pago" }).click();
  const pagar = page.getByRole("dialog", { name: new RegExp(`^Pagar ${nome} · `) });
  await expect(pagar).toContainText("Prefere: Pix · bia@e2e.test");
  await pagar.locator("#comprovante").setInputFiles({ name: "comprovante.png", mimeType: "image/png", buffer: PNG_1X1 });
  await pagar.getByRole("button", { name: "Confirmar pagamento" }).click();
  await expect(page.getByText("Pagamento registrado")).toBeVisible();
  await expect(pagar).toBeHidden();
  await expect(page.getByRole("list", { name: /^Pagos em / })).toContainText("Pago");

  const [linha] = await sql`select l.id, l.closing_id, l.status, l.total_cents, r.id as receipt_id
    from payroll_lines l left join payroll_receipts r on r.line_id = l.id
    where l.tenant_id = ${tid} and l.professional_id = ${bia}`;
  expect(linha).toMatchObject({ status: "paid", total_cents: 7000 });
  expect(linha!.receipt_id).not.toBeNull();

  // Profissional: Meus números mostra Recebido; a folha tem o comprovante e o recibo
  const ctxPro = await entrarComo(browser, sql, tid, "professional", bia, nome);
  const proPage = await ctxPro.newPage();
  await proPage.goto("/meus-numeros");
  await expect(proPage.getByRole("heading", { name: "Fechamentos" })).toBeVisible();
  await proPage.getByRole("button", { name: /Recebido/ }).click();
  const relatorio = proPage.getByRole("dialog");
  await expect(relatorio).toContainText("Você recebeu");
  const comprovante = relatorio.getByRole("link", { name: "Ver comprovante" });
  await expect(comprovante).toBeVisible();
  const imagem = await proPage.request.get((await comprovante.getAttribute("href"))!);
  expect(imagem.status()).toBe(200);
  expect(imagem.headers()["content-type"]).toMatch(/^image\//);
  const recibo = relatorio.getByRole("link", { name: "Recibo (PDF)" });
  const urlRecibo = (await recibo.getAttribute("href"))!;
  expect(urlRecibo).toBe(`/fechamentos/${linha!.closing_id}/recibo/${bia}`);
  await proPage.goto(urlRecibo);
  await expect(proPage.getByRole("heading", { name: "Recibo de pagamento" })).toBeVisible();
  await expect(proPage.getByRole("region", { name: "Resumo" })).toContainText(/70,00/);
  await ctxPro.close();

  // Gerente: sem barra, sem fechamentos; recibo e comprovante dão 404 mesmo com o id certo
  const ctxGer = await entrarComo(browser, sql, tid, "admin", null, "Luana");
  const ger = await ctxGer.newPage();
  await ger.goto("/gestao");
  await expect(ger.getByRole("heading", { name: "Gestão" }).first()).toBeVisible();
  await expect(ger.getByRole("link", { name: /Pagar a equipe/ })).toHaveCount(0);
  await ger.goto("/pagamentos?aba=equipe");
  await expect(ger).toHaveURL(/\/agenda/, { timeout: 30_000 });
  // A página de impressão responde em streaming (loading.tsx): o 404 vem no corpo, não no status HTTP
  await ger.goto(urlRecibo);
  await expect(ger.getByRole("heading", { name: "Recibo de pagamento" })).toHaveCount(0);
  await expect(ger.locator("body")).not.toContainText("70,00");
  await expect(ger.locator("body")).not.toContainText(nome);
  expect((await ger.request.get(`/api/payroll/receipts/${linha!.receipt_id}`)).status()).toBe(404);
  await ctxGer.close();
  await sql.end();
});
