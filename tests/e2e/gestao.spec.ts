import postgres from "postgres";
import { expect, test } from "./fixtures";
import { abrirMenu, entrarComo, salaoComBia } from "./salao";

/* Segmento 2A: menu por intenção, Gestão (dona e gerente) e Meus números (profissional). */

/** Os itens de um grupo do menu do avatar, pelo título pequeno acima dos cartões. */
const grupo = (menu: import("@playwright/test").Locator, titulo: string) =>
  menu.locator("div").filter({ has: menu.page().locator(`p:text-is("${titulo}")`) }).last().getByRole("list");

test("dona com 2 profissionais: grupo Gestão no menu, Ajustes sem Equipe e Gestão com a folha", async ({ page }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome } = await salaoComBia(page, sql, "09");
  await sql.end();

  // Menu: Gestão e Equipe no grupo Gestão; Financeiro com o selo Admin
  await page.goto("/agenda");
  const menu = await abrirMenu(page);
  const gestao = grupo(menu, "Gestão");
  await expect(gestao.getByRole("link", { name: "Gestão", exact: true })).toBeVisible();
  await expect(gestao.getByRole("link", { name: "Equipe", exact: true })).toBeVisible();
  await expect(gestao.getByRole("link", { name: /^Financeiro/ })).toContainText("Admin");
  await expect(gestao.getByRole("link", { name: "Equipe", exact: true })).not.toContainText("Admin");
  await expect(menu.getByRole("link", { name: "Meus números" })).toHaveCount(0);

  // Ajustes só configura: sem Equipe nem Recursos
  await page.goto("/ajustes");
  await expect(page.getByRole("heading", { level: 1, name: "Ajustes" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^(Equipe|Recursos)/ })).toHaveCount(0);
  await page.goto("/ajustes/equipe");
  await expect(page).toHaveURL(/\/equipe$/);

  // Comissão desligada: o número grande é a ocupação, com o atalho para as Regras da equipe
  await page.goto("/gestao");
  await expect(page.getByText(/^Ocupação do salão/)).toBeVisible();
  await expect(page.getByRole("link", { name: /Ligue a comissão em Regras da equipe/ })).toBeVisible();
  // ...e exporta mesmo assim, sem nenhum valor em dinheiro
  await expect(page.getByRole("button", { name: "Exportar" })).toBeVisible();
  const planilha = await page.request.get("/api/gestao/planilha");
  expect(planilha.status()).toBe(200);
  const csv = await planilha.text();
  expect(csv).toContain("Profissional;Vínculo;Atendimentos;Ocupação (%);Faltas (%)\r\n");
  expect(csv).not.toMatch(/R\$|Recebido|Acerto|\d+,\d{2}/);
  await page.goto("/gestao/imprimir");
  await expect(page.getByRole("heading", { name: /^Gestão/ })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("R$");
  await expect(page.getByRole("columnheader", { name: "Recebido" })).toHaveCount(0);

  await page.goto("/equipe?regras=1");
  const comissao = page.getByRole("switch", { name: "Comissão automática" });
  await expect(comissao).toHaveAttribute("aria-checked", "false");
  await comissao.click();
  await expect(page.getByText("Comissão automática ligada")).toBeVisible();

  await page.goto("/gestao");
  await expect(page.getByText(/^A pagar à equipe/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Exportar" })).toBeVisible();

  // Tocar na profissional abre a folha dela
  await page.getByRole("list", { name: "Por profissional" }).getByRole("button", { name: new RegExp(nome) }).click();
  const folha = page.getByRole("dialog");
  await expect(folha.getByText(nome)).toBeVisible();
  await expect(folha.getByText("atendimentos", { exact: true })).toBeVisible();
  const ver = folha.getByRole("link", { name: "Ver atendimentos" });
  await expect(ver).toHaveAttribute("href", /^\/agendamentos\?profissional=[0-9a-f-]+&de=\d{4}-\d{2}-\d{2}&ate=\d{4}-\d{2}-\d{2}$/);
  await expect(folha.getByRole("link", { name: "Vínculo e comissão" })).toHaveAttribute("href", /\/equipe\?p=/);

  // "Ver atendimentos" abre a lista só dela no período (passado incluído)
  await ver.click();
  await expect(page).toHaveURL(/\/agendamentos\?profissional=/);
  await expect(page.getByRole("heading", { name: `Atendimentos de ${nome}` })).toBeVisible();
  await expect(page.getByRole("group", { name: "Período" })).toHaveCount(0);

  // Id de outro salão (ou inválido) não filtra nada de fora: cai na lista normal
  await page.goto("/agendamentos?profissional=00000000-0000-4000-8000-000000000000&de=2026-01-01&ate=2026-01-31");
  await expect(page.getByRole("heading", { name: "Agendamentos" })).toBeVisible();
});

test("gerente: Gestão sem R$, sem regras, sem impressão e sem Meus números", async ({ page, browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { tid } = await salaoComBia(page, sql, "14");
  // Comissão ligada: nem assim a gerente recebe valores
  await sql`insert into tenant_features (tenant_id, commission_enabled) values (${tid}, true)
    on conflict (tenant_id) do update set commission_enabled = true`;
  const ctx = await entrarComo(browser, sql, tid, "admin", null, "Luana");
  await sql.end();
  const ger = await ctx.newPage();

  await ger.goto("/gestao");
  await expect(ger.getByRole("heading", { level: 1, name: "Gestão" })).toBeVisible();
  await expect(ger.getByText(/^Ocupação do salão/)).toBeVisible();
  await expect(ger.getByText(/R\$/)).toHaveCount(0);
  await expect(ger.getByRole("button", { name: "Exportar" })).toHaveCount(0);

  await ger.goto("/recursos");
  await expect(ger).toHaveURL(/\/equipe\?regras=1$/);
  await expect(ger.getByRole("button", { name: /Regras da equipe/ })).toHaveCount(0);
  await expect(ger.getByRole("dialog")).toHaveCount(0);
  await ger.goto("/gestao/imprimir");
  await expect(ger).toHaveURL(/\/gestao$/);
  await ger.goto("/meus-numeros");
  await expect(ger).toHaveURL(/\/gestao$/);
  const res = await ger.request.get("/api/gestao/planilha");
  expect(res.status()).toBe(403);
  await ctx.close();
});

test("profissional: Meu trabalho com Meus números; Gestão leva para Meus números", async ({ page, browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { tid, bia, nome } = await salaoComBia(page, sql, "16");
  const ctx = await entrarComo(browser, sql, tid, "professional", bia, nome);
  await sql.end();
  const pro = await ctx.newPage();

  await pro.goto("/agenda");
  const menu = await abrirMenu(pro);
  await expect(menu.getByText("Meu trabalho", { exact: true })).toBeVisible();
  await expect(grupo(menu, "Meu trabalho").getByRole("link", { name: "Meus números" })).toBeVisible();
  await expect(menu.getByRole("link", { name: "Gestão", exact: true })).toHaveCount(0);

  await pro.goto("/gestao");
  await expect(pro).toHaveURL(/\/meus-numeros$/);
  await expect(pro.getByRole("heading", { level: 1, name: "Meus números" })).toBeVisible();
  await expect(pro.getByText(/Você vê só o seu/)).toBeVisible();

  await pro.goto("/equipe");
  await expect(pro).not.toHaveURL(/\/equipe/);
  await ctx.close();
});
