import AxeBuilder from "@axe-core/playwright";
import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Locator, Page } from "@playwright/test";
import postgres from "postgres";
import { expect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { weekdayOf } from "../../src/features/hours/slots";
import { addDays, todayStr } from "../../src/lib/dates";
import { perfilCompleto } from "./perfil-salao";
import { motorSemDesenho, semWebGL2 } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);

// Conta com a chave do vidro só deste arquivo (ADMIN_USER_IDS em playwright.config.ts)
const CONTA = "e2e-vidro-ajustes";
test.describe.configure({ mode: "serial" });

/** Primeiro dia útil depois de hoje: no domingo a grade do Quando? ficaria vazia. */
function diaUtil() {
  let d = addDays(todayStr(), 1);
  while (weekdayOf(d) === 0) d = addDays(d, 1);
  return d;
}
const DIA = diaUtil();

/** Estúdio novo com duas clientes; a Ana tem horário marcado amanhã. */
async function estudio(context: BrowserContext) {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const token = randomUUID().replace(/-/g, "");
  await sql`delete from tenants where id in (select tenant_id from memberships where user_id = ${CONTA})`;
  await sql`insert into "user" (id, name, email, "emailVerified")
    values (${CONTA}, 'Dono', ${`${CONTA}@e2e.test`}, true) on conflict (id) do nothing`;
  const p = perfilCompleto("Dono");
  const [{ id }] = await sql`insert into tenants (name, owner_name, business_phone, segments, plan, billing_test, trial_ends_at, monthly_goal_cents)
    values ('Estúdio Vidro', ${p.ownerName}, ${p.businessPhone}, ${p.segments}, 'individual', true, now() + interval '30 hours', 500000) returning id`;
  await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at, page_tours_seen)
    values (${CONTA}, ${id}, now(), now(), ${PAGE_TOUR_IDS})`;
  await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${id}, 'Pé e mão', 90, 8000), (${id}, 'Unha em gel', 60, 12000)`;
  await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Maria Souza', '+5511900000073'), (${id}, 'Ana Lima', '+5511900000074')`;
  await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status, deposit_requested_cents)
    select ${id}, c.id, s.id, ${`${DIA}T09:00:00-03:00`}, ${`${DIA}T10:00:00-03:00`}, 12000, 'confirmed', null
    from clients c, services s where c.tenant_id = ${id} and c.name = 'Ana Lima' and s.tenant_id = ${id} and s.name = 'Unha em gel'`;
  await sql`insert into appointment_services (appointment_id, tenant_id, service_id, position, price_cents, duration_min)
    select id, tenant_id, service_id, 0, 12000, 60 from appointments where tenant_id = ${id}`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${CONTA})`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
  return id as string;
}

/** Primeiro toque depois de abrir a página: pode chegar antes de ela ficar interativa, então repete até `alvo` aparecer. */
const abre = (botao: Locator, alvo: Locator) =>
  expect(async () => {
    if (!(await alvo.isVisible())) await botao.click({ timeout: 2000 });
    await expect(alvo).toBeVisible({ timeout: 2000 });
  }).toPass();

const semRolagemLateral = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test("Ajuda abre em blocos e a regra de pagamento salva pela lista curta", async ({ page, context }, info) => {
  await semWebGL2(context);
  await estudio(context);
  await page.goto("/ajustes/suporte");
  const duvida = page.getByRole("button", { name: "Os lembretes não chegaram para o cliente" });
  await abre(duvida, page.getByRole("link", { name: "Ver WhatsApp" }));
  await expect(duvida).toHaveAttribute("aria-expanded", "true");
  await semRolagemLateral(page);

  await page.goto("/pagamentos");
  const regra = page.getByRole("button", { name: /^Sinal sugerido \d/ });
  // No computador as duas partes ficam lado a lado, sem abas
  if (info.project.name !== "desktop") await abre(page.getByRole("tab", { name: "Configurar" }), regra);
  const campo = page.getByRole("button", { name: /^Sinal sugerido: / });
  await abre(regra, campo);
  await campo.click();
  const lista = page.getByRole("listbox", { name: "Sinal sugerido" });
  await expect(lista).toBeInViewport({ ratio: 1 });
  await expect.poll(async () => (await new AxeBuilder({ page }).include(".folhinha").analyze()).violations.map((v) => v.id)).toEqual([]);
  // Esc fecha só a lista; a folha continua
  await page.keyboard.press("Escape");
  await expect(lista).toHaveCount(0);
  await campo.click();
  await page.getByRole("option", { name: "50%" }).click();
  await expect(campo).toHaveAccessibleName("Sinal sugerido: 50%");
  // O próprio botão conta que salvou
  const salvar = page.getByRole("button", { name: "Salvar pagamentos" });
  await salvar.click();
  await expect(salvar.getByRole("status")).toHaveText("Pagamentos salvos");
});

test("meta com R$ dentro do campo e vencimento por cima do formulário", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  await page.goto("/financeiro");
  const meta = page.getByRole("dialog", { name: "Meta do mês" });
  await abre(page.getByRole("button", { name: /Editar meta|Definir meta/ }).first(), meta);
  const campo = meta.getByRole("textbox", { name: "Meta" });
  await expect(campo).toHaveValue("5.000,00");
  await meta.getByRole("button", { name: "Limpar meta" }).click();
  await expect(campo).toHaveValue("");
  await meta.getByRole("button", { name: "Salvar meta" }).click();
  await expect(meta.getByRole("alert")).toHaveText("Informe um valor maior que zero.");
  await campo.pressSequentially("600000");
  await expect(campo).toHaveValue("6.000,00");
  await meta.getByRole("button", { name: "Salvar meta" }).click();
  await expect(page.getByText("Meta salva")).toBeVisible();

  await page.getByRole("button", { name: "Lançar despesa" }).click();
  const despesa = page.getByRole("dialog", { name: /despesa/i });
  await despesa.getByRole("switch", { name: "Repetir todo mês" }).click();
  const vence = despesa.getByRole("button", { name: "Vence todo dia" });
  await vence.click();
  const dias = page.getByRole("radiogroup", { name: "Vence todo dia" });
  await expect(dias).toBeInViewport({ ratio: 1 });
  await page.keyboard.press("Escape");
  await expect(dias).toHaveCount(0);
  await vence.click();
  await dias.getByRole("radio", { name: "31", exact: true }).click();
  await expect(vence).toContainText("31");
});

test("preço novo nos marcados: soltar antes volta, deslizar até o fim aplica", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  await page.goto("/servicos");
  const folha = page.getByRole("dialog").first();
  await abre(page.getByRole("button", { name: /Unha em gel/ }).first(), folha);
  await folha.getByRole("textbox", { name: /Preço/ }).fill("130,00");
  await folha.locator("button[type=submit]").click();
  await page.getByRole("button", { name: "Também nos marcados" }).click();
  const trilho = page.getByRole("slider", { name: "Deslize para aplicar" });
  await expect(trilho).toBeAttached();
  const arrasta = async (ate: number) => {
    const b = (await page.locator(".deslize-vidro").boundingBox())!;
    const y = b.y + b.height / 2;
    await page.mouse.move(b.x + 28, y);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) {
      await page.mouse.move(b.x + 28 + ((b.width - 56) * ate * i) / 8, y);
      await page.waitForTimeout(40);
    }
    // Parado antes de soltar: não conta como um impulso
    await page.waitForTimeout(150);
    await page.mouse.up();
  };
  await page.waitForTimeout(700);
  await arrasta(0.4);
  await expect(trilho).toHaveValue("0");
  // A bolinha volta com mola: só dá para pegar de novo quando ela chega
  await page.waitForTimeout(800);
  await arrasta(1);
  await expect(page.getByText("1 horário com o preço novo")).toBeVisible();
});

test("cadastro: o botão mostra o salvo, sem aviso no topo; promoção ganha o selo no Agendar", async ({ page, context }) => {
  await semWebGL2(context);
  const tenant = await estudio(context);
  await page.goto("/clientes");
  const folha = page.getByRole("dialog", { name: "Novo cliente" });
  await abre(page.getByRole("button", { name: "Novo cliente" }).first(), folha);
  const salvar = folha.getByRole("button", { name: "Salvar cliente" });
  await folha.getByRole("textbox", { name: "Nome" }).fill("Carla Dias");
  await salvar.click();
  await expect(salvar).toHaveAttribute("data-state", "success");
  await expect(folha).toHaveCount(0);
  await expect(page.getByText("Cliente cadastrado")).toHaveCount(0);
  await expect(page.getByText("Carla Dias").first()).toBeVisible();

  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await sql`insert into promotions (tenant_id, discount_kind, discount_value, service_ids, max_clients)
    select ${tenant}, 'pct', 20, array_agg(id), 30 from services where tenant_id = ${tenant} and name = 'Unha em gel'`;
  await sql.end();
  await page.goto("/calendario");
  const agendar = page.getByRole("dialog", { name: "Novo agendamento" });
  const novo = page.getByRole("button", { name: /^(Agendar|Novo agendamento)$/ }).first();
  // No celular o + da barra abre as três ações
  if ((page.viewportSize()?.width ?? 0) < 768) {
    const criar = page.getByRole("button", { name: "Criar", exact: true });
    await expect(criar).toBeVisible(); // até o vidro chegar, o + é o de sempre e agenda direto
    await abre(criar, novo);
    await expect(page.getByRole("button", { name: "Novo cliente" }).last()).toBeVisible();
    await expect(page.getByRole("button", { name: "Bloquear horário" })).toBeVisible();
  }
  await abre(novo, agendar);
  await agendar.getByRole("button", { name: /Maria Souza/ }).last().click();
  await expect(agendar.getByRole("button", { name: /Unha em gel.*Promoção −20%/ })).toBeVisible();
  await expect(agendar.locator(".selo-oferta")).toHaveCount(1);
  await semRolagemLateral(page);
});

test("com o motor ligado: sair da conta pergunta no meio da tela", async ({ page, context }, info) => {
  await motorSemDesenho(context);
  test.setTimeout(120_000); // WebGL em software no CI: cada toque espera a página
  await estudio(context);
  await page.goto("/");
  const sair = page.getByRole("button", { name: "Sair da conta" });
  await abre(page.getByRole("button", { name: info.project.name === "desktop" ? /Perfil e conta/ : /^Abrir menu/ }), sair);
  await sair.click();
  const pergunta = page.locator("dialog[open]").filter({ hasText: "Para voltar, você entra de novo" });
  await expect(pergunta.locator(".notif-panel[data-glass-ready]")).toBeVisible({ timeout: 30_000 });
  await expect(pergunta.getByRole("button", { name: "Cancelar" })).toBeFocused();
  await pergunta.getByRole("button", { name: "Cancelar" }).click();
  await expect(pergunta).toHaveCount(0);
});

test("Meu perfil: campos em vidro, e excluir a conta só segurando e com a palavra", async ({ page, context }) => {
  await semWebGL2(context);
  await estudio(context);
  await page.goto("/perfil");
  await page.waitForLoadState("networkidle"); // clique antes da hidratação se perde (CI lento)
  await page.getByRole("button", { name: /Seu nome/ }).click();
  const nome = page.getByRole("dialog", { name: "Seu nome" });
  await expect(nome.locator(".campo-vidro")).toBeVisible({ timeout: 15_000 });
  await page.reload();
  await page.waitForLoadState("networkidle");
  const folha = page.getByRole("dialog", { name: "Excluir sua conta?" });
  const segurar = async (botao: Locator) => {
    await botao.scrollIntoViewIfNeeded();
    const caixa = (await botao.boundingBox())!;
    await page.mouse.move(caixa.x + 60, caixa.y + caixa.height / 2);
    await page.mouse.down();
  };
  const conta = page.getByRole("button", { name: "Segure para excluir minha conta" });
  // Soltar antes do fim não abre nada
  await segurar(conta);
  await page.waitForTimeout(500);
  await page.mouse.up();
  await expect(folha).toHaveCount(0);
  await segurar(conta);
  await expect(folha).toBeVisible();
  await page.mouse.up();
  await expect(folha.getByRole("button", { name: "Segure para excluir" })).toBeDisabled();
  await folha.getByLabel("Digite EXCLUIR para confirmar").fill("excluir");
  await expect(folha.getByRole("button", { name: "Segure para excluir" })).toBeEnabled();
  const { violations } = await new AxeBuilder({ page }).include('[role="dialog"]').analyze();
  expect(violations).toEqual([]);
  await folha.getByRole("button", { name: "Cancelar" }).click();
  await expect(folha).toHaveCount(0);
  await semRolagemLateral(page);
});
