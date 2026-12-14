import postgres from "postgres";
import { expect, test } from "./fixtures";
import { entrarComo, salaoComBia } from "./salao";

/* Planos por profissional (Empresa): a dona cria com escopo e a parceira tem a própria página. */

test("dona cria o pacote só com a Bia; a parceira vê as dela e as do salão sem preço", async ({ page, browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome, tid, bia } = await salaoComBia(page, sql, "08");
  await sql`update professionals set bond = 'partner', salon_pct = 40 where id = ${bia}`;
  const [{ id: dona }] = await sql`select default_professional_id(${tid}) as id`;
  const [{ id: corte }] = await sql`select id from services where tenant_id = ${tid} limit 1`;
  const oferta = (nomeOferta: string, escopo: string[] | null) =>
    sql`insert into package_templates (tenant_id, kind, name, service_id, service_ids, sessions_total, price_cents, professional_ids)
      values (${tid}, 'sessions', ${nomeOferta}, ${corte}, ${[corte]}, 4, 16000, ${escopo})`;
  await oferta("Do salão inteiro", null);
  await oferta("Só da dona", [dona]);

  // Dona: "+ Criar oferta" com o passo "Para quem?"
  await page.goto("/planos?aba=pacotes");
  await page.getByRole("button", { name: "+ Criar oferta" }).click();
  await page.getByRole("dialog", { name: "Criar oferta" }).getByRole("button", { name: /^Pacote/ }).click();
  const novo = page.getByRole("dialog", { name: /Novo pacote|Pacote criado/ });
  await novo.getByRole("button", { name: "Continuar" }).click();
  await expect(novo).toContainText("Para quem é este pacote?");
  await novo.getByRole("radio", { name: /Profissionais escolhidas/ }).check();
  await expect(novo.getByRole("button", { name: "Continuar" })).toBeDisabled();
  await novo.getByRole("checkbox", { name: nome }).check();
  await novo.getByRole("button", { name: "Continuar" }).click();
  await novo.getByRole("button", { name: "Continuar" }).click();
  await novo.getByRole("textbox", { name: "Nome da promoção (opcional)" }).fill("Da Bia");
  await novo.getByRole("button", { name: "Criar pacote" }).click();
  await novo.getByRole("button", { name: "Pronto" }).click();
  const cartao = page.getByRole("region", { name: "Pacotes à venda" }).getByRole("listitem", { name: "Da Bia: Ativo" });
  await expect(cartao).toContainText(`Só com ${nome}`);

  const ctx = await entrarComo(browser, sql, tid, "professional", bia, "Bia");
  await sql.end();
  const dela = await ctx.newPage();
  await dela.goto("/planos");
  await expect(dela.getByRole("tab", { name: "Ofertas" })).toBeVisible();
  await expect(dela.getByRole("tab", { name: "Minhas clientes" })).toBeVisible();
  // A da dona com ela no escopo é do salão para quem atende: consulta, sem preço nem botão
  const salao = dela.getByRole("region", { name: "Do salão" });
  await expect(salao.getByRole("listitem", { name: "Do salão inteiro" })).toBeVisible();
  await expect(salao.getByRole("listitem", { name: "Da Bia" })).toBeVisible();
  await expect(salao).not.toContainText("R$");
  await expect(salao.getByRole("button")).toHaveCount(0);
  await expect(dela.getByText("Só da dona")).toHaveCount(0);

  // Cria a própria sem o passo "Para quem?"
  await dela.getByRole("button", { name: "+ Criar oferta" }).click();
  await dela.getByRole("dialog", { name: "Criar oferta" }).getByRole("button", { name: /^Pacote/ }).click();
  const meu = dela.getByRole("dialog", { name: /Novo pacote|Pacote criado/ });
  await meu.getByRole("button", { name: "Continuar" }).click();
  await expect(meu).toContainText("Só com você");
  await expect(meu).not.toContainText("Para quem");
  await meu.getByRole("button", { name: "Continuar" }).click();
  await meu.getByRole("textbox", { name: "Nome da promoção (opcional)" }).fill("Minha oferta");
  await meu.getByRole("button", { name: "Criar pacote" }).click();
  await meu.getByRole("button", { name: "Pronto" }).click();
  await expect(dela.getByRole("region", { name: "Minhas" }).getByRole("listitem", { name: "Minha oferta: Ativo" })).toBeVisible();
  await ctx.close();
});
