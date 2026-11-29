import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { expect, test } from "./fixtures";

// Onboarding V2: telas "Você" e "Seu salão" antes de Horários (conta nova) ou sozinhas (conta antiga sem os dados)

async function preencheVoceESalao(page: import("@playwright/test").Page, salao: string) {
  await expect(page.getByRole("heading", { name: "Como você se chama?" })).toBeVisible();
  await page.getByLabel("Nome", { exact: true }).fill("Carla");
  await page.getByLabel("Sobrenome").fill("Mendes");
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(page.getByRole("heading", { name: "Agora, o seu salão" })).toBeVisible();
  await page.getByLabel("Nome do salão").fill(salao);
  // Sem segmento não salva: aponta o campo
  await page.getByLabel("Telefone do salão").fill("11987654321");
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

test.describe("conta nova", () => {
  test.use({ tourDone: false, entradaFeita: false, perfilSalao: false });

  test("a agenda manda para o primeiro acesso, que pede nome e salão antes de Horários", async ({ page }) => {
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/primeiro-acesso/);
    const salao = `Studio Carla ${randomUUID().slice(0, 6)}`;
    await preencheVoceESalao(page, salao);
    await expect(page.getByRole("heading", { name: "Quando você atende?" })).toBeVisible();
    const t = await salaoSalvo(salao);
    expect(t.owner_name).toBe("Carla Mendes");
    expect(t.business_phone).toBe("+5511987654321");
    expect(t.segments).toEqual(["colorista"]);
  });
});

test.describe("conta antiga sem os dados do salão", () => {
  test.use({ perfilSalao: false });

  test("passa só por Você e Seu salão e volta para a agenda", async ({ page }) => {
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/primeiro-acesso/);
    await preencheVoceESalao(page, `Studio Carla ${randomUUID().slice(0, 6)}`);
    await expect(page).toHaveURL(/\/agenda/);
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/agenda/);
  });
});
