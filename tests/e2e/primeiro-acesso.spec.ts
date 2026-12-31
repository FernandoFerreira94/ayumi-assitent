import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { expect, test } from "./fixtures";
import { passStoreGate } from "./store-gate";

// Onboarding V2: telas "Você" e "Seu salão" antes de Horários (conta nova) ou sozinhas (conta antiga sem os dados)

/** "Você": com o nome da conta (Google) ele já vem no título. */
const VOCE = /Como você se chama\?|Posso te chamar de/;

/** Primeira tela da conta nova: o mascote. Quem não quer escolher agora pula e fica com a Bolha. */
async function pulaMascote(page: import("@playwright/test").Page) {
  await expect(page.getByRole("heading", { name: /^Prazer/ })).toBeVisible();
  await page.getByRole("button", { name: "Pular", exact: true }).click();
}

async function preencheVoceESalao(page: import("@playwright/test").Page, salao: string) {
  await expect(page.getByRole("heading", { name: VOCE })).toBeVisible();
  // A explicação mora na folha "Como funciona?", não na tela
  await expect(page.getByText("É assim que o Bubbly fala com você no app.")).toHaveCount(0);
  await page.getByRole("button", { name: "Como funciona?" }).click();
  await expect(page.getByRole("dialog").getByText("É assim que o Bubbly fala com você no app.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: VOCE })).toBeVisible();
  await page.getByLabel("Nome", { exact: true }).fill("Carla");
  await page.getByLabel("Sobrenome").fill("Mendes");
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(page.getByRole("heading", { name: "Onde você atende?" })).toBeVisible();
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

test("do login para o Painel a passagem entre páginas não deixa erro", async ({ page, context }) => {
  const sessao = await context.cookies();
  await context.clearCookies();
  await passStoreGate(page);
  const erros: string[] = [];
  page.on("pageerror", (e) => erros.push(e.message));
  await page.goto("/login");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await context.addCookies(sessao);
  await page.evaluate(() => location.assign("/entrar"));
  await expect(page).toHaveURL(/\/agenda/);
  await page.waitForLoadState("load");
  expect(erros).toEqual([]);
});

test.describe("conta nova", () => {
  test.use({ tourDone: false, entradaFeita: false, perfilSalao: false });

  test("a agenda manda para o primeiro acesso, que começa pelo mascote e pede nome e salão antes de Horários", async ({
    page,
  }) => {
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/primeiro-acesso/);
    const salao = `Studio Carla ${randomUUID().slice(0, 6)}`;
    // Seu assistente vem primeiro: opcional, a escolha troca as cores na hora e fica salva
    await expect(page.getByRole("heading", { name: /^Prazer/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Voltar" })).toHaveCount(0);
    await expect(page.getByRole("list", { name: "Assistentes" }).getByRole("button")).toHaveCount(6);
    await page.getByRole("button", { name: "Ver todos" }).click();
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
    await page.getByRole("button", { name: "Voltar" }).click();
    // Nome e salão já estão salvos e se pulam: a tela anterior que aparece é o mascote
    await expect(page.getByRole("heading", { name: /^Prazer/ })).toBeVisible();
  });

  test("do login para o primeiro acesso o mascote e a folha andam de uma página à outra", async ({ page, context }) => {
    const sessao = await context.cookies();
    await context.clearCookies();
    await passStoreGate(page);
    await page.addInitScript(() => {
      addEventListener("pagereveal", (e) => {
        void (e as Event & { viewTransition?: { ready: Promise<void> } }).viewTransition?.ready.then(() => {
          const partes = document.getAnimations().map((a) => (a.effect as KeyframeEffect).pseudoElement);
          sessionStorage.setItem("passagem", JSON.stringify(partes));
        });
      });
    });
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await context.addCookies(sessao);
    await page.evaluate(() => location.assign("/entrar"));
    await expect(page.getByRole("heading", { name: /^Prazer/ })).toBeVisible();
    const partes = await page.evaluate(() => sessionStorage.getItem("passagem"));
    expect(partes).toContain("::view-transition-group(pal-mascote)");
    expect(partes).toContain("::view-transition-group(pal-folha)");
  });

  test("Você tem Voltar e volta para o mascote", async ({ page }) => {
    await page.goto("/primeiro-acesso");
    await pulaMascote(page);
    await expect(page.getByRole("heading", { name: VOCE })).toBeVisible();
    await page.getByRole("button", { name: "Voltar" }).click();
    await expect(page.getByRole("heading", { name: /^Prazer/ })).toBeVisible();
  });

  test("depois de Horários: Mensagens (opcional, já ativas), O que o Bubbly faz e o resumo com WhatsApp para depois", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/primeiro-acesso");
    await pulaMascote(page);
    await preencheVoceESalao(page, `Studio Carla ${randomUUID().slice(0, 6)}`);
    await page.getByRole("button", { name: "Salvar horários" }).click();

    await expect(page.getByRole("heading", { name: "Já escrevi as mensagens." })).toBeVisible();
    await expect(page.getByText("Opcional · leva 1 minuto")).toHaveCount(0);
    await expect(page.getByText("5 de 9")).toBeVisible();
    await expect(page.getByText("Assim o cliente recebe o lembrete")).toHaveCount(0);
    // Fechada, diz quais são e como estão; nada para ligar sem querer
    await expect(page.getByRole("list", { name: "Mensagens" }).getByText("Ativa", { exact: true })).toHaveCount(7);
    await page.getByRole("button", { name: "Ver e editar mensagens" }).click();
    await expect(page.getByRole("region").first()).toHaveAccessibleName("Ao agendar");
    if (process.env.SHOT_DIR)
      await page.screenshot({ path: `${process.env.SHOT_DIR}/entrada-mensagens.png`, fullPage: true });
    await page.getByRole("button", { name: "Continuar", exact: true }).click();

    // Avisos, Agenda e Localização dependem do aparelho: pula as que aparecerem
    const intro = page.getByRole("heading", { name: "O que eu faço por você." });
    for (let i = 0; i < 4 && !(await intro.isVisible()); i++) {
      await page.getByRole("button", { name: "Pular", exact: true }).click();
      await page.waitForTimeout(200);
    }
    await expect(intro).toBeVisible();
    // As quatro partes numa lista só, cada uma com a sua frase
    await expect(page.getByText("Marque em 3 toques", { exact: false })).toBeVisible();
    for (const name of ["Agenda", "Clientes", "Vagas", "Financeiro"])
      await expect(page.getByText(name, { exact: true })).toBeVisible();
    if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/entrada-intro.png` });
    await page.getByRole("button", { name: "Continuar" }).click();

    // Instalar o app é a última tela e só aparece no navegador (no iPhone de teste aparece): "Fazer depois"
    const install = page.getByRole("heading", { name: /Coloque o Bubbly|Baixe o Bubbly|Abra no navegador/ });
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

test.describe("celular pequeno", () => {
  test.use({ tourDone: false, entradaFeita: false, perfilSalao: false, viewport: { width: 375, height: 667 } });

  test("o endereço cabe: a folha rola por dentro, o botão fica à vista e o título não é coberto", async ({ page }) => {
    await page.goto("/primeiro-acesso");
    await pulaMascote(page);
    await page.getByLabel("Nome", { exact: true }).fill("Carla");
    await page.getByRole("button", { name: "Continuar" }).click();
    const titulo = page.getByRole("heading", { name: "Onde você atende?" });
    await expect(titulo).toBeVisible();
    await expect(page.locator("[data-fantasma]")).toHaveCount(0);
    const ultimo = page.getByLabel("UF");
    await ultimo.scrollIntoViewIfNeeded();
    const salvar = (await page.getByRole("button", { name: "Salvar e continuar" }).boundingBox())!;
    const campo = (await ultimo.boundingBox())!;
    expect(salvar.y + salvar.height).toBeLessThanOrEqual(667);
    expect(campo.y + campo.height).toBeLessThanOrEqual(salvar.y + 1);
    const t = (await titulo.boundingBox())!;
    const folha = (await page.locator(".pal-folha").boundingBox())!;
    expect(t.y + t.height).toBeLessThanOrEqual(folha.y);
  });
});

test.describe("conta antiga sem os dados do salão", () => {
  test.use({ perfilSalao: false });

  test("passa só por Você e Seu salão e volta para a agenda", async ({ page }) => {
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/primeiro-acesso/);
    // Conta antiga só preenche o perfil: nada de mascote, e Você não tem Voltar
    await expect(page.getByRole("heading", { name: VOCE })).toBeVisible();
    await expect(page.getByRole("button", { name: "Voltar" })).toHaveCount(0);
    await preencheVoceESalao(page, `Studio Carla ${randomUUID().slice(0, 6)}`);
    await expect(page).toHaveURL(/\/agenda/);
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/agenda/);
  });
});
