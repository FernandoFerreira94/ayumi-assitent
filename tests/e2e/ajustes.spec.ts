import AxeBuilder from "@axe-core/playwright";
import postgres from "postgres";
import { expect, test } from "./fixtures";

test("Ajustes em abas: cada linha abre a sua seção e a seta volta para a mesma aba", async ({ page }) => {
  await page.goto("/ajustes");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  for (const [aba, query, row, title] of [
    ["Atendimento", "atendimento", "Mensagens para o cliente", "Mensagens"],
    ["Atendimento", "atendimento", "Expediente", "Expediente"],
    ["Conta", "conta", "Ajuda e suporte", "Ajuda e suporte"],
  ] as const) {
    await page.getByRole("tab", { name: aba }).click();
    await page.getByRole("link", { name: new RegExp(`^${row}`) }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await page.getByRole("link", { name: "Voltar" }).click();
    await expect(page).toHaveURL(new RegExp(`/ajustes\\?aba=${query}$`));
    await expect(page.getByRole("tab", { name: aba })).toHaveAttribute("aria-selected", "true");
  }
});

test("Conexões abrem em acordeão ali mesmo, um por vez, com o estado na linha", async ({ page }) => {
  await page.goto("/ajustes");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  await expect(page.getByRole("tab", { name: "Conexões" })).toHaveAttribute("aria-selected", "true");
  const whatsapp = page.locator("#ajuste-whatsapp");
  const calendarios = page.locator("#ajuste-calendarios");
  // Sem WhatsApp no teste: a linha diz o estado sem abrir, e o topo cobra
  await expect(whatsapp.locator("[data-tone]")).toBeVisible();
  await expect(calendarios.locator("[data-tone]")).toHaveText("Não conectado");
  await expect(page.getByRole("heading", { name: /^Falta/ })).toBeVisible();

  await whatsapp.click();
  await expect(whatsapp).toHaveAttribute("aria-expanded", "true");
  await expect(page).toHaveURL(/\/ajustes$/);
  await expect(page.locator("#conexao-whatsapp").getByText("WhatsApp", { exact: true })).toBeVisible();

  await calendarios.click();
  await expect(calendarios).toHaveAttribute("aria-expanded", "true");
  await expect(whatsapp).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("#conexao-calendarios").getByRole("region", { name: "Google Agenda" })).toBeVisible();

  await calendarios.click();
  await expect(calendarios).toHaveAttribute("aria-expanded", "false");
});

test("Notificações em acordeão: liga a localização e o selo acompanha", async ({ page }) => {
  await page.goto("/ajustes");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  const notif = page.locator("#ajuste-notificacoes");
  await expect(notif.locator("[data-tone]")).toBeVisible();
  await notif.click();
  await expect(page.locator("#conexao-notificacoes").getByRole("region", { name: "Localização" })).toBeVisible();
});

test("seção aberta direto: a seta cai na lista de Ajustes", async ({ page }) => {
  await page.goto("/ajustes/expediente");
  await page.getByRole("link", { name: "Voltar" }).click();
  await expect(page).toHaveURL(/\/ajustes$/);
});

test("link antigo /ajustes#google abre a seção Calendários", async ({ page }) => {
  await page.goto("/ajustes#google");
  await expect(page).toHaveURL(/\/ajustes\/calendarios#google$/);
  await expect(page.getByRole("heading", { level: 1, name: "Calendários" })).toBeVisible();
});

test("Notificação sem texto longo nem aviso de teste; Ajustes sem histórico de versões", async ({ page }) => {
  await page.goto("/ajustes/notificacoes");
  await expect(page.getByRole("heading", { name: "Notificação" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Enviar aviso de teste" })).toHaveCount(0);
  await page.goto("/ajustes?aba=conta");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  await expect(page.getByRole("button", { name: "Verificar atualização" })).toBeVisible();
  await expect(page.getByText("O que mudou")).toHaveCount(0);
});

for (const href of [
  "/ajustes",
  "/ajustes?aba=atendimento",
  "/ajustes?aba=conta",
  "/ajustes/whatsapp",
  "/ajustes/calendarios",
  "/ajustes/notificacoes",
  "/ajustes/mensagens",
  "/ajustes/expediente",
  "/ajustes/estabelecimento",
  "/perfil",
]) {
  test(`acessibilidade: ${href} sem violações sérias`, async ({ page }) => {
    await page.goto(href);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
  });
}

test("Meu perfil mostra o e-mail da conta para a dona e para a gerente", async ({ page }) => {
  await page.goto("/perfil");
  const email = page.getByRole("list", { name: "Você" }).getByText(/@e2e\.test$/);
  await expect(email).toBeVisible();
  const address = await email.innerText();

  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`update memberships set role = 'admin' where user_id = (select id from "user" where email = ${address})`;
  await sql.end();
  await page.reload();
  // Gerente não edita o estabelecimento, mas vê o cartão e com que e-mail entra
  await expect(page.getByRole("link", { name: /^(Editar|Editar dados|Adicionar)/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Seu nome|Excluir minha conta/ })).toHaveCount(0);
  await expect(email).toHaveText(address);
});

test("Meu perfil: Editar leva ao Estabelecimento e o telefone novo aparece no cartão", async ({ page }) => {
  await page.goto("/perfil");
  await page.waitForLoadState("networkidle");
  const cartao = page.getByRole("region", { name: "Cartão de visita" });
  await cartao.getByRole("link", { name: /^Editar/ }).click();
  await page.getByLabel("Telefone comercial").fill("12987650000");
  await page.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(page.getByText("Estabelecimento atualizado").first()).toBeVisible();
  await page.getByRole("link", { name: "Voltar" }).click();
  await expect(cartao.getByText("(12) 98765-0000")).toBeVisible();
});

test("Meu perfil em 320 px com textos longos: sem rolagem de lado", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/perfil");
  const email = await page.getByRole("list", { name: "Você" }).getByText(/@e2e\.test$/).innerText();
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const longo = "Espacodebelezaebemestarmariaeduardavasconcelosdealbuquerque";
  await sql`update tenants set name = ${longo}, owner_name = ${longo}, address = ${longo}, instagram = 'mariaeduardavasconcelos'
    where id = (select tenant_id from memberships where user_id = (select id from "user" where email = ${email}))`;
  await sql.end();
  await page.reload();
  await expect(page.getByRole("region", { name: "Cartão de visita" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test("Ajustes tem os links de Política de privacidade e Termos do site público", async ({ page }) => {
  await page.goto("/ajustes?aba=conta");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  const legal = page.getByRole("navigation", { name: "Documentos legais" });
  await expect(legal.getByRole("link", { name: "Política de privacidade" })).toHaveAttribute(
    "href",
    "https://bubbly.app.br/privacidade",
  );
  await expect(legal.getByRole("link", { name: "Termos" })).toHaveAttribute("href", "https://bubbly.app.br/termos");
});

test("Ajustes em 375 px: as três abas sem rolagem de lado", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 });
  for (const aba of ["conexoes", "atendimento", "conta"]) {
    await page.goto(`/ajustes?aba=${aba}`);
    await expect(page.getByRole("tabpanel")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
});
