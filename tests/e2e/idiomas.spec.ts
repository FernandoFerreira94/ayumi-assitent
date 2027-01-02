import { expect, test } from "@playwright/test";
import { cookieIdioma, entrarComo } from "./idiomas-conta";

/** Estas contas veem o Liquid Glass (a mesma lista da chave): na máquina do CI, sem placa de vídeo, ele trava os toques. */
const semVidro = (page: import("@playwright/test").Page) => page.emulateMedia({ reducedMotion: "reduce", contrast: "more" });

const login = async (page: import("@playwright/test").Page, lang: string) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.context().addCookies([{ name: "bubbly_lang", value: lang, url: "http://localhost:3100" }]);
  await page.goto("/login");
  await expect(page.getByRole("button", { name: /Google/ })).toBeVisible();
  return errors;
};

test("o cookie de idioma vale para a página", async ({ page }) => {
  const errors = await login(page, "es");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  expect(errors).toEqual([]);
});

test("cookie inválido abre em português, sem erro", async ({ page }) => {
  const errors = await login(page, "xx");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  expect(errors).toEqual([]);
});

test("conta antiga sem escolha volta para português e não recarrega em laço", async ({ page, context }) => {
  await entrarComo(context, "e2e-idioma-antiga");
  await cookieIdioma(context, "en");
  let cargas = 0;
  page.on("load", () => (cargas += 1));
  await page.goto("/agenda");
  await expect(page.locator("html")).toHaveAttribute("lang", "pt-BR");
  await page.waitForTimeout(2000);
  expect(cargas).toBeLessThanOrEqual(2);
});

test("quem entra vê o próprio idioma, não o que outra pessoa deixou no aparelho", async ({ page, context }) => {
  await entrarComo(context, "e2e-idioma-es", { locale: "es" });
  await cookieIdioma(context, "en");
  await page.goto("/agenda");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  expect((await context.cookies()).find((c) => c.name === "bubbly_lang")?.value).toBe("es");
});

test.describe("celular em espanhol", () => {
  test.use({ locale: "es-AR" });

  test("conta nova vê Español marcado, continua e cai no assistente em espanhol", async ({ page, context }) => {
    await entrarComo(context, "e2e-idioma-nova", { entradaFeita: false });
    test.slow();
    await semVidro(page);
    await page.goto("/primeiro-acesso");
    await expect(page.getByRole("heading", { name: "¿En qué idioma hablamos?" })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Español" })).toBeChecked();
    await expect(page.getByRole("button", { name: "Salir y terminar después" })).toBeVisible();
    await page.getByRole("radio", { name: "English" }).click();
    await expect(page.getByRole("heading", { name: "Which language should we use?" })).toBeVisible();
    await page.getByRole("radio", { name: "Español" }).click();
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await expect(page.getByRole("list", { name: "Assistentes" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    // Voltar mostra a escolha salva
    await page.getByRole("button", { name: "Volver" }).click();
    await expect(page.getByRole("radio", { name: "Español" })).toBeChecked();
  });
});

test("em Ajustes, trocar para inglês vale na hora e continua após recarregar", async ({ page, context }) => {
  await entrarComo(context, "e2e-idioma-ajustes");
  test.slow();
  await semVidro(page);
  await page.goto("/ajustes?aba=conta");
  const ingles = page.getByRole("radio", { name: "English" });
  // A linha vem pronta do servidor: um toque antes de a página responder se perde (máquina lenta do CI)
  await expect(async () => {
    // Com a folha já aberta o resto da tela some: tocar de novo só se ela não apareceu
    if (!(await ingles.isVisible())) await page.getByRole("button", { name: /Idioma/ }).click({ timeout: 10_000 });
    await expect(ingles).toBeVisible({ timeout: 3000 });
  }).toPass();
  await ingles.click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("button", { name: /Language/ })).toContainText("English");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("quem não tem a chave não vê a linha Idioma", async ({ page, context }) => {
  await entrarComo(context, "e2e-sem-idioma");
  await page.goto("/ajustes?aba=conta&idioma=1");
  await expect(page.getByRole("link", { name: /Estabelecimento/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Idioma/ })).toHaveCount(0);
});

for (const [lang, google, criar] of [
  ["en", "Continue with Google", "Create account"],
  ["es", "Continuar con Google", "Crear cuenta"],
] as const) {
  test(`login em ${lang}, sem chave crua e sem rolagem lateral em 320 px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.context().addCookies([{ name: "bubbly_lang", value: lang, url: "http://localhost:3100" }]);
    await page.goto("/login?semloja=1");
    const seguir = page.getByRole("button", { name: /browser|navegador/ });
    await seguir.click({ timeout: 3000 }).catch(() => {});
    await expect(page.getByRole("button", { name: google })).toBeVisible();
    await expect(page.getByRole("button", { name: criar })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/login\.|Continuar com o Google|Criar conta/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
}

test.describe("primeiro acesso traduzido", () => {
  test.use({ locale: "en-US", viewport: { width: 320, height: 640 } });

  test("os passos saem em inglês, sem chave crua e sem rolagem lateral", async ({ page, context }) => {
    await entrarComo(context, "e2e-idioma-passos", { entradaFeita: false });
    test.slow();
    await semVidro(page);
    await page.goto("/primeiro-acesso");
    const semRolagem = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(page.getByRole("heading", { name: /^Nice to meet you/ })).toBeVisible();
    await semRolagem();
    await page.getByRole("button", { name: "Skip", exact: true }).click();
    await expect(page.getByRole("heading", { name: "When do you work?" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Monday" })).toBeVisible();
    await semRolagem();
    await page.getByRole("button", { name: "Save hours" }).click();
    await expect(page.getByRole("heading", { name: "I've already written the messages." })).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/entrada\.|Continuar|Salvar/);
    await semRolagem();
  });
});

for (const [lang, t] of [
  ["en", { abrir: /^Open menu/, equipe: "Team", conta: "Account", aba: "Connections", titulo: "Settings", tour: "Replay the app tour", balao: "It all starts here", depois: "Next" }],
  ["es", { abrir: /^Abrir menú/, equipe: "Equipo", conta: "Cuenta", aba: "Conexiones", titulo: "Ajustes", tour: "Volver a ver el recorrido", balao: "Todo empieza aquí", depois: "Siguiente" }],
] as const) {
  test(`menu e Ajustes em ${lang}, sem chave crua e sem rolagem lateral em 320 px`, async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await entrarComo(context, `e2e-idioma-menu-${lang}`, { locale: lang });
    test.slow();
    await semVidro(page);
    const semRolagem = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.goto("/ajustes");
    await expect(page.getByRole("heading", { level: 1, name: t.titulo })).toBeVisible();
    await expect(page.getByRole("tab", { name: t.aba })).toBeVisible();
    // Enquanto a página chega em pedaços há mais de um <main> escondido
    await expect(page.locator("main").filter({ visible: true })).not.toContainText(/ajustes\.|Atendimento|Não conectado|Falta 1 coisa|Faltam/);
    await semRolagem();
    await page.getByRole("tab", { name: t.conta }).click();
    await semRolagem();
    // Peças comuns: o tour abre traduzido e o botão do menu do 2º balão continua sendo achado
    const balao = page.getByRole("heading", { name: t.balao });
    await expect(async () => {
      if (!(await balao.isVisible())) await page.getByRole("button", { name: t.tour }).click({ timeout: 10_000 });
      await expect(balao).toBeVisible({ timeout: 3000 });
    }).toPass();
    await expect(page.getByRole("button", { name: t.depois })).toBeVisible();
    await semRolagem();
    // O avatar com o menu mora no Painel (Ajustes abre com o Voltar)
    await page.goto("/agenda");
    const menu = page.getByRole("dialog", { name: /^Men[uú]$/ });
    // O avatar vem pronto do servidor: um toque antes de a página responder se perde
    await expect(async () => {
      if (!(await menu.isVisible())) await page.getByRole("button", { name: t.abrir }).click({ timeout: 10_000 });
      await expect(menu).toBeVisible({ timeout: 3000 });
    }).toPass();
    await expect(menu.getByRole("link", { name: t.equipe })).toBeVisible();
    await expect(menu).not.toContainText(/menu\.|Pendências|Serviços|Sair da conta/);
    await semRolagem();
  });
}
