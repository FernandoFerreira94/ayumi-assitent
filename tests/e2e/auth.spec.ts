import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import postgres from "postgres";
import { perfilCompleto } from "./perfil-salao";
import { passStoreGate } from "./store-gate";

test.beforeEach(({ page }) => passStoreGate(page));

test("sem sessão, a agenda manda para o login", async ({ page }) => {
  await page.goto("/agenda");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
});

test("login mostra mensagem quando a conta não tem acesso", async ({ page }) => {
  await page.goto("/login?error=NOT_ALLOWED");
  // Texto aparece no formulário e no toast: basta o primeiro
  await expect(page.getByText("Este e-mail ainda não está liberado no app.", { exact: false }).first()).toBeVisible();
});

test("login mostra mensagem genérica em outros erros", async ({ page }) => {
  await page.goto("/login?error=oauth_failed");
  await expect(page.getByText("Não foi possível entrar", { exact: false }).first()).toBeVisible();
});

test("clicar em entrar mostra o carregamento", async ({ page }) => {
  await page.route("**/api/auth/sign-in/social", async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.abort();
  });
  await page.goto("/login");
  await page.getByRole("button", { name: "Continuar com o Google" }).click();
  await expect(page.getByRole("button", { name: "Abrindo o Google…" })).toBeDisabled();
});

test.describe("cadastro por e-mail e senha", () => {
  const email = "novo@e2e.test"; // liberado em ALLOWED_EMAILS no playwright.config

  test("cria a conta e pede para confirmar o e-mail; sem confirmar não entra", async ({ page }) => {
    // Só este teste usa o e-mail liberado (os outros rodam em paralelo e não mexem nele)
    const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
    await sql`delete from "user" where email = ${email}`;
    await sql.end();
    await page.goto("/login");
    await page.getByRole("button", { name: "Criar conta" }).click();
    await page.getByLabel("Seu nome").fill("Ana");
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    await page.getByLabel("Crie uma senha").fill("Senha-segura-123!");
    await page.getByRole("button", { name: "Criar conta" }).click();
    await expect(page.getByRole("heading", { name: "Falta só um toque." })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    await expect(page.getByRole("button", { name: /Reenviar em \d+s/ })).toBeDisabled();

    await page.getByRole("button", { name: "Já confirmei, quero entrar" }).click();
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    await page.getByLabel("Senha", { exact: true }).fill("Senha-segura-123!");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Falta só um toque." })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("e-mail fora da lista do piloto avisa na hora", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Criar conta" }).click();
    await page.getByLabel("Seu nome").fill("Intrusa");
    await page.getByLabel("E-mail", { exact: true }).fill("fora@e2e.test");
    await page.getByLabel("Crie uma senha").fill("Senha-segura-123!");
    await page.getByRole("button", { name: "Criar conta" }).click();
    await expect(page.getByText("Este e-mail ainda não está liberado no app.", { exact: false }).first()).toBeVisible();
  });

  test("link de confirmação vencido volta para o login com aviso", async ({ page }) => {
    await page.goto("/login?confirmado=1&error=TOKEN_EXPIRED");
    await expect(page.getByText("Este link de confirmação venceu", { exact: false }).first()).toBeVisible();
  });
});

test.describe("login por e-mail e senha", () => {
  const email = `senha@e2e.test`;

  test.beforeAll(async () => {
    // Conta com senha criada direto no banco (como fica depois de "Criar senha" em Ajustes)
    const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
    await sql`delete from "user" where email = ${email}`;
    const uid = randomUUID();
    await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, 'Yumi', ${email}, true)`;
    await sql`insert into account (id, "accountId", "providerId", "userId", password)
      values (${randomUUID()}, ${uid}, 'credential', ${uid}, ${await hashPassword("senha-segura-123")})`;
    const p = perfilCompleto("Yumi");
    const [{ id: tid }] = await sql`insert into tenants (name, owner_name, business_phone, segments)
      values ('Estúdio Senha', ${p.ownerName}, ${p.businessPhone}, ${p.segments}) returning id`;
    await sql`insert into memberships (user_id, tenant_id, tour_done_at) values (${uid}, ${tid}, now())`;
    await sql.end();
  });

  test("erra a senha e entra de novo", async ({ page }) => {
    await page.goto("/login");
    await page.getByRole("button", { name: "Continuar com e-mail" }).click();
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    await page.getByLabel("Senha", { exact: true }).fill("senha-errada-999");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    await expect(page.getByText("E-mail ou senha incorretos.")).toBeVisible();
    // o Bubbly reage ao toque e não atrapalha o formulário
    await page.getByRole("button", { name: "Bubbly, toque para brincar" }).click();
    // Só a animação: nenhuma legenda dizendo o que ele está fazendo
    await expect(page.getByText("Pulinho")).toHaveCount(0);

    await page.getByLabel("Senha", { exact: true }).fill("senha-segura-123");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    // Passa pelo /entrar (navegação completa): folga para a máquina carregada
    await expect(page).toHaveURL(/\/agenda/, { timeout: 10_000 });
  });
});

test.describe("sair e entrar de novo", () => {
  const email = `sair@e2e.test`;

  test.beforeAll(async () => {
    const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
    await sql`delete from "user" where email = ${email}`;
    const uid = randomUUID();
    await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, 'Yumi', ${email}, true)`;
    await sql`insert into account (id, "accountId", "providerId", "userId", password)
      values (${randomUUID()}, ${uid}, 'credential', ${uid}, ${await hashPassword("senha-segura-123")})`;
    const p = perfilCompleto("Yumi");
    const [{ id: tid }] = await sql`insert into tenants (name, owner_name, business_phone, segments)
      values ('Estúdio Sair', ${p.ownerName}, ${p.businessPhone}, ${p.segments}) returning id`;
    await sql`insert into memberships (user_id, tenant_id, tour_done_at) values (${uid}, ${tid}, now())`;
    await sql.end();
  });

  async function entrar(page: import("@playwright/test").Page) {
    await page.getByRole("button", { name: "Continuar com e-mail" }).click();
    await page.getByLabel("E-mail", { exact: true }).fill(email);
    await page.getByLabel("Senha", { exact: true }).fill("senha-segura-123");
    await page.getByRole("button", { name: "Entrar", exact: true }).click();
    // Passa pelo /entrar (navegação completa): folga para a máquina carregada
    await expect(page).toHaveURL(/\/agenda/, { timeout: 10_000 });
  }

  // Bug: sair com o menu aberto deixava o <dialog> modal vivo na tela escondida e o login não respondia ao toque
  test("sai pelo menu e entra com outra conta sem fechar o app", async ({ page }) => {
    // IP próprio: o limite de login por IP (3 a cada 10 s) não pode somar os logins dos outros testes
    await page.setExtraHTTPHeaders({
      "x-forwarded-for": `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`,
    });
    await page.goto("/login");
    // Aparelho novo vê os 7 dias grátis; depois que uma conta entrou, não vê mais
    const aviso = page.getByRole("note").filter({ hasText: "7 dias grátis" });
    await expect(aviso).toHaveCount(1);
    await entrar(page);
    await page.getByRole("button", { name: "Abrir menu" }).click();
    await page.getByRole("button", { name: "Sair da conta" }).click();
    await page.getByRole("button", { name: "Sair", exact: true }).click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Entrar no Bubbly" })).toBeVisible();
    await expect(aviso).toHaveCount(0);
    // Nenhum diálogo modal sobrando por trás do login
    await expect.poll(() => page.evaluate(() => document.querySelectorAll("dialog:modal").length)).toBe(0);
    await entrar(page);
  });
});

test.describe("esqueci a senha", () => {
  // Cada teste com um IP próprio: o limite por IP (3 pedidos de link a cada 10 min) não vaza entre testes e retries
  test.beforeEach(async ({ page }) => {
    const ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
    await page.setExtraHTTPHeaders({ "x-forwarded-for": ip });
  });

  test("e-mail que não existe recebe a mesma resposta", async ({ page }) => {
    await page.goto("/login?esqueci=1");
    await page.getByLabel("E-mail da conta").fill("ninguem@e2e.test");
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByRole("heading", { name: "Olhe seu e-mail." })).toBeVisible();
  });

  test("pede o link, cria a senha nova e já entra; o link não vale de novo", async ({ page }) => {
    // Conta só do Google (sem senha), própria deste teste: o link cria a senha e já entra
    const email = `esqueci-${randomUUID()}@e2e.test`;
    const db = postgres(process.env.DATABASE_URL!, { max: 1 });
    const uid = randomUUID();
    await db`insert into "user" (id, name, email, "emailVerified") values (${uid}, 'Yumi', ${email}, true)`;
    const p = perfilCompleto("Yumi");
    const [{ id: tid }] = await db`insert into tenants (name, owner_name, business_phone, segments)
      values ('Estúdio Esqueci', ${p.ownerName}, ${p.businessPhone}, ${p.segments}) returning id`;
    await db`insert into memberships (user_id, tenant_id, tour_done_at) values (${uid}, ${tid}, now())`;
    await db.end();

    await page.goto("/login");
    await page.getByRole("button", { name: "Continuar com e-mail" }).click();
    await page.getByRole("button", { name: "Esqueci minha senha" }).click();
    await page.getByLabel("E-mail da conta").fill(email);
    await page.getByRole("button", { name: "Enviar link" }).click();
    await expect(page.getByRole("heading", { name: "Olhe seu e-mail." })).toBeVisible();

    // O token que iria no e-mail
    const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
    const [row] = await sql`select v.identifier from verification v join "user" u on u.id = v.value
      where u.email = ${email} and v.identifier like 'reset-password:%' order by v."createdAt" desc limit 1`;
    await sql.end();
    const token = String(row.identifier).slice("reset-password:".length);
    const link = `/api/auth/reset-password/${token}?callbackURL=${encodeURIComponent("/redefinir-senha")}`;

    await page.goto(link);
    await expect(page).toHaveURL(/\/redefinir-senha\?token=/);
    await page.getByLabel("Nova senha").fill("Nova-senha-forte-1!");
    await page.getByLabel("Repita a senha").fill("outra-coisa");
    await page.getByRole("button", { name: "Salvar e entrar" }).click();
    await expect(page.getByText("As duas senhas não são iguais.")).toBeVisible();

    await page.getByLabel("Nova senha").fill("Nova-senha-forte-1!");
    await page.getByLabel("Repita a senha").fill("Nova-senha-forte-1!");
    await page.getByRole("button", { name: "Salvar e entrar" }).click();
    await expect(page).toHaveURL(/\/agenda/);

    // Uso único: o mesmo link agora cai em "Link expirado"
    await page.context().clearCookies();
    await page.goto(link);
    await expect(page.getByRole("heading", { name: "Link expirado" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Pedir um novo link" })).toBeVisible();
  });
});
