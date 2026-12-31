import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { expect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { perfilCompleto } from "./perfil-salao";
import { semWebGL2 } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);

/**
 * Gaveta dos Próximos em vidro (iPhone 15). Conta com a chave própria (ADMIN_USER_IDS do playwright.config),
 * separada da de vidro.spec.ts: os dois arquivos rodam em paralelo e um atendimento aqui barraria os bloqueios de lá.
 */
const ADMIN = "e2e-admin-gaveta";

async function comoDono(context: BrowserContext) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const token = randomUUID().replace(/-/g, "");
  await sql`insert into "user" (id, name, email, "emailVerified")
            values (${ADMIN}, 'Dono', 'dono-gaveta@e2e.test', true) on conflict (id) do nothing`;
  let [m] = await sql`select tenant_id from memberships where user_id = ${ADMIN}`;
  if (!m) {
    const p = perfilCompleto("Dono");
    const [{ id }] = await sql`insert into tenants (name, owner_name, business_phone, segments, plan)
      values ('Estúdio Vidro', ${p.ownerName}, ${p.businessPhone}, ${p.segments}, 'empresa') returning id`;
    await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at, page_tours_seen)
      values (${ADMIN}, ${id}, now(), now(), ${PAGE_TOUR_IDS})`;
    m = { tenant_id: id };
  }
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${ADMIN})`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
  return m.tenant_id as string;
}

/** Duas profissionais e uma cliente em atendimento agora (para o Concluir); `limpa` tira tudo de novo. */
async function diaNaGaveta(tid: string) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const limpa = async () => {
    await sql`delete from appointments where tenant_id = ${tid}`;
    await sql`delete from professionals where tenant_id = ${tid} and display_name like 'Vidro %'`;
  };
  await limpa();
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'Escova', 60, 8000) returning id`;
  for (const [nome, pos, fone] of [
    ["Bia", 1, "1"],
    ["Carla", 2, "2"],
  ] as const) {
    const [{ id: pro }] =
      await sql`insert into professionals (tenant_id, display_name, position, color) values (${tid}, ${"Vidro " + nome}, ${pos}, 'rosa') returning id`;
    const [{ id: cli }] = await sql`insert into clients (tenant_id, name, phone_e164)
      values (${tid}, ${"Cliente " + nome}, ${`+55119${fone}${String(Date.now()).slice(-7)}`}) returning id`;
    await sql`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${tid}, ${cli}, ${svc}, ${pro}, now() - interval '5 minutes', now() + interval '45 minutes', 8000, 'confirmed')`;
  }
  return async () => {
    await limpa();
    await sql.end();
  };
}

// Os dois testes usam a mesma conta e o mesmo dia
test.describe.configure({ mode: "serial" });

/** Entra na conta com um atendimento agora e devolve a gaveta; `limpa` tira tudo de novo. */
async function preparar(page: Page, context: BrowserContext) {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, "a gaveta só existe no celular");
  // Perto da meia-noite o atendimento de agora cairia em outro dia
  const hora = new Date(Date.now() - 3 * 3600_000).getUTCHours();
  test.skip(hora === 0 || hora === 23, "perto da meia-noite não há atendimento de hoje");
  const limpa = await diaNaGaveta(await comoDono(context));
  const lingueta = page.getByRole("button", { name: /Abrir próximos de hoje/ });
  const gaveta = page.getByRole("dialog", { name: "Próximos de hoje" });
  const abrir = async () => {
    // Antes da hidratação a lingueta não abre: repete até abrir
    await expect(async () => {
      if (!(await gaveta.isVisible())) await lingueta.tap({ timeout: 1000 });
      await expect(gaveta).toBeVisible({ timeout: 1000 });
    }).toPass();
  };
  return { gaveta, lingueta, abrir, limpa };
}

test("gaveta dos Próximos em vidro: desenha dentro dela e o motor sai ao fechar", async ({ page, context }) => {
  test.slow(); // WebGL em software no CI
  const { gaveta, lingueta, abrir, limpa } = await preparar(page, context);
  try {
    await page.goto("/agenda");
    // Fechada, nada de vidro na gaveta
    await expect(lingueta).toBeVisible();
    await expect(page.locator(".next-drawer [data-glass-host]")).toHaveCount(0);

    await abrir();
    const x = gaveta.getByRole("button", { name: "Fechar" });
    const pronto = async (alvo: typeof x) => expect(alvo).toHaveAttribute("data-glass-ready", "", { timeout: 20_000 });
    await pronto(x);
    // Profissionais no tablet de vidro, como Hoje/Amanhã
    await expect(gaveta.getByRole("tablist", { name: "Profissional" })).toHaveClass(/abas-vidro/);
    if (process.env.PRINTS_DIR) await page.screenshot({ path: `${process.env.PRINTS_DIR}/tablet-todas.png` });
    await gaveta.getByRole("tab", { name: /^Vidro Bia/ }).tap();
    if (process.env.PRINTS_DIR) {
      await page.waitForTimeout(2000);
      await page.screenshot({ path: `${process.env.PRINTS_DIR}/tablet-bia.png` });
    }
    await pronto(gaveta.getByRole("group", { name: "Ações do atendimento" }));
    await pronto(gaveta.getByRole("link", { name: "Concluir" }));

    await x.tap();
    await expect(gaveta).toBeHidden({ timeout: 15_000 });
    await expect(page.locator(".next-drawer canvas")).toHaveCount(0, { timeout: 15_000 });
  } finally {
    await limpa();
  }
});

test("gaveta dos Próximos em vidro: os botões respondem ao toque, também sem WebGL2", async ({ page, context }) => {
  test.slow();
  await semWebGL2(context);
  const { gaveta, abrir, limpa } = await preparar(page, context);
  const vidro = page.locator(".next-drawer [data-glass-host]");
  try {
    await page.goto("/agenda");
    await abrir();
    await expect(vidro.first()).toBeVisible();
    await gaveta.getByRole("tab", { name: "Amanhã" }).tap();
    await expect(gaveta.getByRole("tab", { name: "Amanhã" })).toHaveAttribute("aria-selected", "true");
    await gaveta.getByRole("tab", { name: /^Hoje/ }).tap();
    await expect(gaveta.getByRole("tab", { name: /^Hoje/ })).toHaveAttribute("aria-selected", "true");
    await gaveta.getByRole("tab", { name: /^Vidro Bia/ }).tap();

    // Remarcar: a folha abre por cima e continua aberta depois que o vidro da gaveta sai
    await gaveta.getByRole("button", { name: "Remarcar" }).tap();
    const editar = page.getByRole("dialog", { name: "Editar Cliente" });
    await expect(editar).toBeVisible();
    await expect(vidro).toHaveCount(0);
    await expect(editar).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(editar).toBeHidden();

    await abrir();
    await gaveta.getByRole("button", { name: "Fechar" }).tap();
    await expect(gaveta).toBeHidden();

    await abrir();
    await gaveta.getByRole("link", { name: "Concluir" }).tap();
    await expect(gaveta).toBeHidden();
    await expect(page).toHaveURL(/appt=/);
  } finally {
    await limpa();
  }
});
