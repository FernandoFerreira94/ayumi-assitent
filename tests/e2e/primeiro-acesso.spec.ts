import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { expect, test } from "./fixtures";

// Onboarding V2: telas "Você" e "Seu salão" antes de Horários (conta nova) ou sozinhas (conta antiga sem os dados)

/** Primeira tela da conta nova: o mascote. Quem não quer escolher agora pula e fica com a Bolha. */
async function pulaMascote(page: import("@playwright/test").Page) {
  await expect(page.getByRole("heading", { name: "Escolha seu assistente" })).toBeVisible();
  await page.getByRole("button", { name: "Pular", exact: true }).click();
}

async function preencheVoceESalao(page: import("@playwright/test").Page, salao: string) {
  await expect(page.getByRole("heading", { name: "Como você se chama?" })).toBeVisible();
  // A explicação mora na folha "Como funciona?", não na tela
  await expect(page.getByText("É assim que o Bubbly fala com você no app.")).toHaveCount(0);
  await page.getByRole("button", { name: "Como funciona?" }).click();
  await expect(page.getByRole("dialog").getByText("É assim que o Bubbly fala com você no app.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Como você se chama?" })).toBeVisible();
  await page.getByLabel("Nome", { exact: true }).fill("Carla");
  await page.getByLabel("Sobrenome").fill("Mendes");
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(page.getByRole("heading", { name: "Agora, o seu estabelecimento" })).toBeVisible();
  await page.getByLabel("Nome do estabelecimento").fill(salao);
  // Sem segmento não salva: aponta o campo
  await page.getByLabel("Telefone do estabelecimento").fill("11987654321");
  await page.getByRole("button", { name: "Salvar e continuar" }).click();
  await expect(page.getByText("Marque pelo menos um segmento")).toBeVisible();
  await page.getByRole("button", { name: "Segmentos" }).click();
  await page.getByRole("option", { name: "Colorista" }).click();
  await page.getByRole("button", { name: "Salvar e continuar" }).click();
}

async function salaoSalvo(salao: string) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  // Nome único por teste: os specs rodam em paralelo no mesmo banco
  const [t] = await sql`select owner_name, business_phone, segments from tenants where name = ${salao}`;
  await sql.end();
  return t;
}

async function mascoteSalvo(salao: string) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const [m] = await sql`select m.mascot from memberships m join tenants t on t.id = m.tenant_id where t.name = ${salao}`;
  await sql.end();
  return m?.mascot;
}

test.describe("conta nova", () => {
  test.use({ tourDone: false, entradaFeita: false, perfilSalao: false });

  test("a agenda manda para o primeiro acesso, que começa pelo mascote e pede nome e salão antes de Horários", async ({
    page,
  }) => {
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/primeiro-acesso/);
    const salao = `Studio Carla ${randomUUID().slice(0, 6)}`;
    // Seu assistente vem primeiro: opcional, a escolha troca as cores na hora e fica salva
    await expect(page.getByRole("heading", { name: "Escolha seu assistente" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Voltar" })).toHaveCount(0);
    await page.getByRole("tab", { name: "Masculino" }).click();
    await page.getByRole("button", { name: "Topete", exact: true }).click();
    await expect(page.locator("html")).toHaveAttribute("data-mascot", "topete");
    await page.getByRole("button", { name: "Continuar com Topete" }).click();
    await preencheVoceESalao(page, salao);
    await expect(page.getByRole("heading", { name: "Quando você atende?" })).toBeVisible();
    const t = await salaoSalvo(salao);
    expect(t.owner_name).toBe("Carla Mendes");
    expect(t.business_phone).toBe("+5511987654321");
    expect(t.segments).toEqual(["colorista"]);
    // A escolha ficou salva: mesmo sem nada guardado no aparelho, o app não volta para a Bolha
    expect(await mascoteSalvo(salao)).toBe("topete");
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-mascot", "topete");
  });

  test("Horários tem Voltar e volta para a tela anterior", async ({ page }) => {
    await page.goto("/primeiro-acesso");
    await pulaMascote(page);
    await preencheVoceESalao(page, `Studio Carla ${randomUUID().slice(0, 6)}`);
    await expect(page.getByRole("heading", { name: "Quando você atende?" })).toBeVisible();
    // Ícone acima do título, como nas outras telas padronizadas
    await expect(page.locator("main .icon-tile").first()).toBeVisible();
    await page.getByRole("button", { name: "Voltar" }).click();
    // Nome e salão já estão salvos e se pulam: a tela anterior que aparece é o mascote
    await expect(page.getByRole("heading", { name: "Escolha seu assistente" })).toBeVisible();
  });

  test("Você tem Voltar e volta para o mascote", async ({ page }) => {
    await page.goto("/primeiro-acesso");
    await pulaMascote(page);
    await expect(page.getByRole("heading", { name: "Como você se chama?" })).toBeVisible();
    await page.getByRole("button", { name: "Voltar" }).click();
    await expect(page.getByRole("heading", { name: "Escolha seu assistente" })).toBeVisible();
  });

  test("depois de Horários: Mensagens (opcional, já ativas), O que o Bubbly faz e o resumo com WhatsApp para depois", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/primeiro-acesso");
    await pulaMascote(page);
    await preencheVoceESalao(page, `Studio Carla ${randomUUID().slice(0, 6)}`);
    await page.getByRole("button", { name: "Salvar horários" }).click();

    await expect(page.getByRole("heading", { name: "Suas mensagens já estão prontas" })).toBeVisible();
    await expect(page.getByText("Opcional · leva 1 minuto")).toHaveCount(0);
    await expect(page.getByText("5 de 9")).toBeVisible();
    await expect(page.getByText("Assim o cliente recebe o lembrete")).toHaveCount(0);
    await page.getByRole("button", { name: "Ver e editar mensagens" }).click();
    await expect(page.getByRole("region").first()).toHaveAccessibleName("Ao agendar");
    if (process.env.SHOT_DIR)
      await page.screenshot({ path: `${process.env.SHOT_DIR}/entrada-mensagens.png`, fullPage: true });
    await page.getByRole("button", { name: "Continuar", exact: true }).click();

    // Avisos, Agenda e Localização dependem do aparelho: pula as que aparecerem
    const intro = page.getByRole("heading", { name: "Tudo o que o Bubbly faz por você" });
    for (let i = 0; i < 4 && !(await intro.isVisible()); i++) {
      await page.getByRole("button", { name: "Pular", exact: true }).click();
      await page.waitForTimeout(200);
    }
    await expect(intro).toBeVisible();
    // Cada cartão tem título, frase explicativa e exemplo
    await expect(page.getByText("Marque em 3 toques", { exact: false })).toBeVisible();
    for (const name of ["Agenda", "Clientes", "Vagas"]) {
      await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Próximo" }).click();
    }
    await expect(page.getByRole("heading", { name: "Financeiro", exact: true })).toBeVisible();
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/entrada-intro.png` });
    await page.getByRole("button", { name: "Continuar" }).click();

    // Instalar o app é a última tela e só aparece no navegador (no iPhone de teste aparece): "Fazer depois"
    const install = page.getByRole("heading", { name: /Instale o Bubbly|Baixe o Bubbly|Abra no navegador/ });
    if (await install.isVisible({ timeout: 1500 }).catch(() => false))
      await page.getByRole("button", { name: "Fazer depois" }).click();

    await expect(page.getByRole("heading", { name: /Tudo pronto, Carla/ })).toBeVisible();
    await expect(page.getByText("7 ativas")).toBeVisible();
    await expect(page.getByText("Conecte quando quiser, em Ajustes")).toBeVisible();
    if (process.env.SHOT_DIR)
      await page.screenshot({ path: `${process.env.SHOT_DIR}/entrada-pronto.png`, fullPage: true });
    await page.getByRole("button", { name: "Começar a usar" }).click();
    await expect(page).toHaveURL(/\/agenda/);
  });
});

test.describe("conta antiga sem os dados do salão", () => {
  test.use({ perfilSalao: false });

  test("passa só por Você e Seu salão e volta para a agenda", async ({ page }) => {
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/primeiro-acesso/);
    // Conta antiga só preenche o perfil: nada de mascote, e Você não tem Voltar
    await expect(page.getByRole("heading", { name: "Como você se chama?" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Voltar" })).toHaveCount(0);
    await preencheVoceESalao(page, `Studio Carla ${randomUUID().slice(0, 6)}`);
    await expect(page).toHaveURL(/\/agenda/);
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/agenda/);
  });
});
