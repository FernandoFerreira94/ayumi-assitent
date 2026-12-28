import postgres from "postgres";
import { expect, test } from "./fixtures";
import { salaoComBia } from "./salao";
import { todayStr } from "../../src/lib/dates";

test("o previsto da agenda abre o Financeiro, que troca de mês e lança um gasto", async ({ page }) => {
  await page.goto(`/calendario?d=${todayStr()}`);
  await page.getByRole("link", { name: /Ver financeiro/ }).click();
  await expect(page).toHaveURL(/\/financeiro$/);
  await expect(page.getByRole("heading", { name: "Financeiro" })).toBeVisible();
  // Conta nova: nada concluído nem gasto ainda
  await expect(page.getByText("Nada recebido nesse mês")).toBeVisible();
  await expect(page.getByText("Nenhuma despesa lançada nesse mês.")).toBeVisible();

  await page.getByRole("link", { name: "Mês anterior" }).click();
  await expect(page).toHaveURL(/m=\d{4}-\d{2}/);

  const resumo = page.getByRole("region", { name: "Resumo" });
  await expect(resumo.getByText("Sem movimento")).toBeVisible();

  await page.getByRole("button", { name: "Lançar despesa" }).click();
  await page.getByLabel("Valor (R$)").fill("15000");
  await page.getByRole("radio", { name: "Aluguel" }).click();
  await page.getByRole("button", { name: "Lançar", exact: true }).click();
  await expect(page.getByText("Despesa lançada", { exact: true })).toBeVisible();
  // Gasto sem ganho: a pizza do saldo avisa que passou
  await expect(resumo.getByText("Passou")).toBeVisible();
  await expect(resumo.getByText(/As despesas passaram dos ganhos em R\$\s150,00\./)).toBeVisible();
  // O anel se desenha ao carregar; com "reduzir movimento" aparece pronto
  const anel = resumo.locator(".pie-draw");
  await expect(anel).toHaveCSS("animation-name", "pie-draw");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(anel).toHaveCSS("animation-name", "none");
  // Lista em acordeão por categoria: abre Aluguel e vê o gasto
  const grupo = page.getByRole("button", { name: /Aluguel\s*1 despesa/ });
  await expect(grupo).toHaveAttribute("aria-expanded", "false");
  await grupo.click();
  await expect(grupo).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: /Editar Aluguel, R\$\s150,00/ })).toBeVisible();
});

test("despesa fixa: cria pelo Repetir todo mês, ajusta só o mês e pausa", async ({ page }) => {
  await page.goto("/financeiro");
  await page.getByRole("button", { name: "Lançar despesa" }).click();
  await page.getByLabel("Valor (R$)").fill("120000");
  await page.getByRole("radio", { name: "Aluguel" }).click();
  await page.getByRole("switch", { name: "Repetir todo mês" }).click();
  await page.getByLabel("Nome").fill("Aluguel do salão");
  await page.getByRole("button", { name: "Vence todo dia" }).click();
  await page.getByRole("radio", { name: "31", exact: true }).click();
  await page.getByRole("button", { name: "Salvar despesa fixa" }).click();
  await expect(page.getByText("Despesa fixa salva", { exact: true })).toBeVisible();

  // Caixa das fixas com o total do mês e o selo de lançadas
  const fixas = page.locator("section", { has: page.getByRole("heading", { name: "Despesas fixas" }) });
  await expect(fixas.getByText(/lançadas/)).toBeVisible();
  await expect(
    fixas.getByRole("button", { name: /Editar Aluguel do salão, R\$\s1\.200,00, todo dia 31/ }),
  ).toBeVisible();

  // Já entrou no mês atual com o selo Fixa; ajusta só este mês
  await page.getByRole("button", { name: /Aluguel\s*1 despesa/ }).click();
  await page
    .getByRole("button", { name: /Editar Aluguel do salão, R\$\s1\.200,00/ })
    .last()
    .click();
  await expect(page.getByText("Muda só este mês")).toBeVisible();
  await page.getByLabel("Valor deste mês (R$)").fill("125000");
  await page.getByRole("button", { name: "Salvar este mês" }).click();
  await expect(page.getByText(/Valor de .+ ajustado/)).toBeVisible();
  // O molde não mudou
  await expect(fixas.getByRole("button", { name: /R\$\s1\.200,00/ })).toBeVisible();

  // Pausa
  await fixas.getByRole("button", { name: /Editar Aluguel do salão/ }).click();
  await page.getByRole("button", { name: "Pausar" }).click();
  await expect(page.getByText("Despesa fixa pausada", { exact: true })).toBeVisible();
  await expect(fixas.getByText("Pausada")).toBeVisible();
});

test("gasto com texto longo sem espaços não estoura a largura da tela", async ({ page }) => {
  await page.goto("/financeiro");
  await page.getByRole("button", { name: "Lançar despesa" }).click();
  await page.getByLabel("Valor (R$)").fill("15000");
  await page.getByLabel(/Observação|Nota/).fill("A".repeat(70));
  await page.getByRole("button", { name: "Lançar", exact: true }).click();
  await expect(page.getByText("Despesa lançada", { exact: true })).toBeVisible();
  const { sw, cw } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    cw: document.documentElement.clientWidth,
  }));
  expect(sw).toBeLessThanOrEqual(cw);
});

test("cria categoria de gasto sem sair da folha, escolhe o dia no calendário e renomeia", async ({ page }) => {
  await page.goto("/financeiro");
  await page.getByRole("button", { name: "Lançar despesa" }).click();
  await page.getByLabel("Valor (R$)").fill("8700");

  // Nova categoria ali mesmo: já vem marcada
  await page.getByRole("button", { name: "Nova" }).click();
  await page.getByLabel("Nova categoria").fill("Cursos");
  await page.getByRole("radio", { name: "Verde" }).click();
  await page.getByRole("radio", { name: "Tesoura" }).click();
  await page.getByRole("button", { name: "Criar", exact: true }).click();
  await expect(page.getByText("Categoria “Cursos” criada")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Cursos" })).toHaveAttribute("aria-checked", "true");
  // Nome repetido (até das padrão) não passa
  await page.getByRole("button", { name: "Nova" }).click();
  await page.getByLabel("Nova categoria").fill("aluguel");
  await page.getByRole("button", { name: "Criar", exact: true }).click();
  await expect(page.getByText(/Já existe um com esse nome/)).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();

  // Dia pelo calendário próprio (sem input de data nativo)
  await page.getByRole("button", { name: "Outro dia" }).click();
  await page.getByRole("button", { name: /^1, / }).first().click();
  await page.getByRole("button", { name: "Lançar", exact: true }).click();
  await expect(page.getByText("Despesa lançada", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Cursos\s*1 despesa/ })).toBeVisible();

  // Renomear muda o nome no Financeiro
  await page.getByRole("button", { name: "Lançar despesa" }).click();
  await page.getByRole("button", { name: "Editar", exact: true }).click();
  await page.getByRole("button", { name: "Editar Cursos" }).click();
  await page.getByLabel("Nome da categoria").fill("Cursos e feiras");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText("Categoria salva", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Categorias de despesa" })).toBeHidden();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Lançar despesa" })).toBeHidden();
  await expect(page.getByRole("button", { name: /Cursos e feiras\s*1 despesa/ })).toBeVisible();
});

test("meta do mês: define R$ 5.000, a barra aparece e some ao remover", async ({ page }) => {
  await page.goto("/financeiro");
  // Sem meta: só o link discreto, nada de barra
  await expect(page.getByRole("progressbar", { name: "Meta do mês" })).toHaveCount(0);
  await page.getByRole("button", { name: "Definir meta" }).click();
  await page.getByLabel("Meta (R$)").fill("500000");
  await page.getByRole("button", { name: "Salvar meta" }).click();
  await expect(page.getByText("Meta salva", { exact: true })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Meta do mês" })).toBeVisible();
  await expect(page.getByText(/de R\$\s5\.000/)).toBeVisible();

  await page.getByRole("button", { name: "Editar meta" }).click();
  await page.getByRole("button", { name: "Remover meta" }).click();
  await expect(page.getByText("Meta removida", { exact: true })).toBeVisible();
  await expect(page.getByRole("progressbar", { name: "Meta do mês" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Definir meta" })).toBeVisible();
});

test("dona com 2 profissionais: abas Despesas e Equipe, folha da profissional e mês mantém a aba", async ({ page }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  // Antes da segunda profissional não há abas
  await page.goto("/financeiro");
  await expect(page.getByRole("heading", { name: "Financeiro" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Abas do Financeiro" })).toHaveCount(0);

  const { nome, tid, bia } = await salaoComBia(page, sql, "08");
  const [done] = await sql`update appointments set status = 'done' where tenant_id = ${tid} and professional_id = ${bia}
    and status = 'confirmed' returning id, client_id`;
  await sql`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, sessions)
    values (${tid}, ${done!.client_id}, ${done!.id}, 'payment', 8000, 0)`;
  await sql.end();

  await page.goto("/financeiro");
  const abas = page.getByRole("navigation", { name: "Abas do Financeiro" });
  await expect(abas.getByRole("link", { name: "Despesas" })).toHaveAttribute("aria-current", "page");
  await abas.getByRole("link", { name: "Equipe" }).click();
  await expect(page).toHaveURL(/aba=equipe/);
  await expect(page.getByText(/^Faturado pela equipe em /)).toBeVisible();
  await expect(page.getByRole("button", { name: "Lançar despesa" })).toHaveCount(0);

  await page.getByRole("button", { name: new RegExp(nome) }).click();
  await expect(page).toHaveURL(new RegExp(`p=${bia}`));
  await expect(page.getByRole("dialog").getByText(/^Faturou em /)).toBeVisible();

  await page.reload();
  await expect(page.getByRole("dialog").getByText(/^Faturou em /)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page).not.toHaveURL(/p=/);

  await page.getByRole("link", { name: "Mês anterior" }).click();
  await expect(page).toHaveURL(/m=\d{4}-\d{2}/);
  await expect(page).toHaveURL(/aba=equipe/);
});
