import { createHmac, randomInt, randomUUID } from "node:crypto";
import postgres from "postgres";
import { todayStr } from "../../src/lib/dates";
import { lastCodeSentTo } from "./fake-whatsapp";
import { expect, test, PAGE_TOUR_IDS } from "./fixtures";
import { abrirMenu, adicionarProfissional, entrarComo, nomeUnico, profissionalDoSalao, salaoComBia } from "./salao";
import { semPilula } from "./sem-pilula";
import { motorSemDesenho } from "./sem-webgl2";

test("dona adiciona profissional, gera o convite e desativa", async ({ page }) => {
  // Equipe saiu de Ajustes (segmento 2A): chega-se pelo menu, no grupo Gestão
  await page.goto("/agenda");
  await (await abrirMenu(page)).getByRole("link", { name: "Equipe", exact: true }).click();
  await expect(page).toHaveURL(/\/equipe$/);
  await expect(page.getByRole("heading", { name: "Equipe", exact: true })).toBeVisible();

  const nome = nomeUnico();
  await adicionarProfissional(page, nome);
  const row = page.getByRole("button", { name: new RegExp(nome) });
  await expect(row).toContainText(/sem acesso ao app/i);
  await expect(row).toContainText("atend.");
  await row.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("list", { name: "Cadastro" })).toBeVisible();
  await sheet.getByRole("button", { name: /Reenviar convite|Convidar/ }).first().click();
  await expect(sheet.getByRole("button", { name: "Enviar convite" })).toBeVisible();
  await sheet.getByRole("button", { name: "Cancelar" }).click();
  await sheet.getByRole("button", { name: "Mais" }).click();
  await page.getByRole("menuitem", { name: /^Desativar/ }).click();
  await sheet.getByRole("button", { name: "Desativar profissional" }).click();
  await expect(page.getByText(`Profissional desativado: ${nome}`)).toBeVisible();
});

test.describe("conta no Individual", () => {
  test.use({ plano: "individual" });

  test("adicionar a 2ª pessoa não entra e leva ao suporte, sem trocar de plano sozinha", async ({ page }) => {
    await page.goto("/equipe");
    await page.getByRole("button", { name: "Adicionar pessoa" }).click();
    const sheet = page.getByRole("dialog").filter({ has: page.getByLabel("Como aparece na agenda") });
    await sheet.getByLabel("Como aparece na agenda").fill("Bia Vaga");
    await sheet.getByLabel("Nome completo").fill("Bia Vaga Silva");
    await sheet.getByLabel("Nascimento").fill("12041996");
    await sheet.getByLabel("WhatsApp", { exact: true }).fill(`119${randomInt(10_000_000, 99_999_999)}`);
    await sheet.getByLabel("E-mail de acesso").fill(`${randomUUID()}@e2e.test`);
    await sheet.getByRole("radio", { name: "Manicure" }).click();
    await sheet.getByRole("button", { name: "Salvar e enviar convite" }).click();
    const aviso = page.getByRole("dialog", { name: "Equipe é do plano Empresa" });
    await expect(aviso).toBeVisible();
    await expect(aviso.getByRole("button", { name: /Mudar/ })).toHaveCount(0);
    await expect(aviso.getByRole("link", { name: "Falar com o suporte" })).toHaveAttribute("href", "/ajustes/suporte");
    await page.goto("/ajustes/plano");
    await expect(page.getByText("Você está no")).toBeVisible();
    await page.getByRole("button", { name: "Empresa. Ver detalhes" }).click();
    await expect(page.getByRole("dialog", { name: "Empresa" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Mudar para/ })).toHaveCount(0);
  });
});

test("convite que não existe mostra o erro sem vazar nada", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(`/convite/${"a".repeat(43)}`);
  // filter: o anunciador de rota do Next também é um role="alert"
  await expect(page.getByRole("alert").filter({ hasText: "convite não é válido" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Entrar com Google" })).toHaveCount(0);
  await ctx.close();
});

test("dona convida, a profissional entra e vê só a própria agenda", async ({ page, browser }) => {
  const nome = nomeUnico();
  // Dona: cadastra a profissional e o convite é criado junto
  await page.goto("/equipe");
  const { token, email, phone } = await adicionarProfissional(page, nome);

  // Um atendimento de hoje para cada uma (a dona fica com a profissional padrão do salão)
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { tid, id: bia } = await profissionalDoSalao(page, sql, nome);
  const [{ id: dona }] = await sql`select default_professional_id(${tid}) as id`;
  const [{ id: svc }] =
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${tid}, 'Corte', 60, 8000) returning id`;
  const tail = String(Date.now()).slice(-8);
  const cliente = async (n: string, fone: string) =>
    (await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, ${n}, ${fone}) returning id`)[0]!.id;
  const cDona = await cliente("Cliente da Dona", "+55119" + tail);
  const cBia = await cliente("Cliente da Bia", "+55118" + tail);
  const hoje = todayStr();
  const marca = async (cli: string, prof: string, h: string) => {
    const ini = `${hoje}T${h}:00:00-03:00`;
    const fim = `${hoje}T${h}:50:00-03:00`;
    // Banco de teste reaproveitado: libera o horário que uma rodada anterior deixou ocupado
    await sql`update appointments set status = 'cancelled'
      where professional_id = ${prof} and status <> 'cancelled'
        and tstzrange(starts_at, blocked_until) && tstzrange(${ini}::timestamptz, ${fim}::timestamptz)`;
    await sql`insert into appointments (tenant_id, client_id, service_id, professional_id, starts_at, ends_at, price_cents, status)
      values (${tid}, ${cli}, ${svc}, ${prof}, ${ini}, ${fim}, 8000, 'confirmed')`;
  };
  await marca(cDona, dona, "10");
  await marca(cBia, bia, "11");

  // Profissional: conta nova, logada, abre o convite e confirma
  const uid = randomUUID();
  const sessao = randomUUID().replace(/-/g, "");
  await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, ${nome}, ${email}, true)`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${sessao}, ${uid})`;
  const ctx = await browser.newContext();
  await semPilula(ctx);
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(sessao).digest("base64");
  await ctx.addCookies([
    {
      name: "better-auth.session_token",
      value: encodeURIComponent(`${sessao}.${sig}`),
      domain: "localhost",
      path: "/",
    },
  ]);
  const pro = await ctx.newPage();
  await pro.goto(`/convite/${token}`);
  await expect(pro.getByText("Entrar na equipe de Estúdio E2E?")).toBeVisible();
  // O convite pede um código: a Bubbly manda pelo WhatsApp (falso no e2e) e a profissional digita os 6 dígitos
  await pro.getByRole("button", { name: "Enviar código" }).click();
  const campo = pro.getByLabel("Código de 6 dígitos");
  await expect(campo).toBeVisible();
  await expect.poll(() => lastCodeSentTo(phone)).not.toBeNull();
  await campo.fill(lastCodeSentTo(phone)!);
  await pro.getByRole("button", { name: "Entrar na equipe" }).click();
  // Primeiro acesso: confere os dados, informa o Pix, vê horário e serviços e termina
  await expect(pro.getByRole("heading", { name: "Confira seus dados" })).toBeVisible();
  // O tour da primeira vez fica de fora deste teste
  await sql`update memberships set tour_done_at = now(), page_tours_seen = ${PAGE_TOUR_IDS} where user_id = ${uid}`;
  await pro.getByRole("button", { name: "Continuar" }).click();
  await expect(pro.getByRole("heading", { name: "Onde você recebe" })).toBeVisible();
  await pro.getByRole("button", { name: "Salvar e continuar" }).click();
  await expect(pro.getByRole("heading", { name: "Seu horário e serviços" })).toBeVisible();
  await pro.getByRole("button", { name: "Continuar" }).click();
  await pro.getByRole("button", { name: "Abrir minha agenda" }).click();
  await pro.waitForURL(/\/agenda/);
  await sql.end();

  // Dona vê o Pix informado em "Como recebe"
  await page.goto("/equipe");
  await page.getByRole("button", { name: new RegExp(nome) }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Editar Como recebe" }).click();
  await expect(page.getByRole("dialog").getByRole("radio", { name: "Pix", exact: true })).toHaveAttribute("aria-checked", "true");

  // Só a agenda dela: a cliente dela aparece, a da dona não; sem filtro "Todas" e sem Financeiro
  await pro.goto("/agenda");
  await expect(pro.getByText("Cliente da Bia").first()).toBeVisible();
  await expect(pro.getByText("Cliente da Dona")).toHaveCount(0);
  await expect(pro.getByRole("button", { name: "Todos" })).toHaveCount(0);
  await pro.goto("/financeiro");
  await expect(pro).not.toHaveURL(/\/financeiro/);

  // A dona continua vendo o salão todo
  await page.goto("/agenda");
  await expect(page.getByText("Cliente da Dona").first()).toBeVisible();
  await expect(page.getByText("Cliente da Bia").first()).toBeVisible();
  await ctx.close();
});

/* ───────────── segmento 1: gerente, clientes da profissional e comissão ───────────── */

test("dona convida uma gerente: ela vê a agenda de todas, sem Financeiro e sem Recursos", async ({ page, browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome } = await salaoComBia(page, sql, "13");

  // Dona: Convidar gerente gera o link
  await page.goto("/equipe");
  await page.getByRole("button", { name: "Convidar gerente" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Gerar link de convite" }).click();
  const link = (await sheet.getByText(/\/convite\//).textContent()) ?? "";
  const token = link.match(/\/convite\/([\w-]+)/)?.[1];
  expect(token).toBeTruthy();

  // Gerente: conta nova aceita o convite
  const uid = randomUUID();
  const sessao = randomUUID().replace(/-/g, "");
  await sql`insert into "user" (id, name, email, "emailVerified") values (${uid}, 'Luana', ${uid + "@e2e.test"}, true)`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${sessao}, ${uid})`;
  const ctx = await browser.newContext();
  await semPilula(ctx);
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(sessao).digest("base64");
  await ctx.addCookies([
    {
      name: "better-auth.session_token",
      value: encodeURIComponent(`${sessao}.${sig}`),
      domain: "localhost",
      path: "/",
    },
  ]);
  const ger = await ctx.newPage();
  await ger.goto(`/convite/${token}`);
  await ger.getByRole("button", { name: "Entrar na equipe" }).click();
  await ger.waitForURL(/\/agenda/);
  await sql`update memberships set tour_done_at = now(), page_tours_seen = ${PAGE_TOUR_IDS} where user_id = ${uid}`;
  const [{ role }] = await sql`select role from memberships where user_id = ${uid}`;
  expect(role).toBe("admin");
  await sql.end();

  await ger.goto("/agenda");
  await expect(ger.getByText("Cliente da Dona").first()).toBeVisible();
  await expect(ger.getByText("Cliente da Bia").first()).toBeVisible();
  await ger.goto("/financeiro");
  await expect(ger).not.toHaveURL(/\/financeiro/);
  await ger.goto("/recursos");
  await expect(ger).toHaveURL(/\/equipe\?regras=1$/);
  await expect(ger.getByRole("dialog")).toHaveCount(0);
  // Na Equipe, a gerente vê nomes e selos, sem vínculo nem valores
  await ger.goto("/equipe");
  await expect(ger.getByText(/Luana/).first()).toBeVisible();
  await expect(ger.getByText(/Parceria|CLT|R\$/)).toHaveCount(0);
  await ger.getByRole("button", { name: new RegExp(nome) }).click();
  await expect(ger.getByRole("dialog").getByRole("list", { name: "Cadastro" })).toBeVisible();
  await expect(ger.getByText(/Parceria|CLT|R\$/)).toHaveCount(0);
  await ctx.close();
});

test("profissional vê só as clientes dela; com o recurso ligado, vê todas", async ({ page, browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { tid, bia, nome } = await salaoComBia(page, sql, "15");
  const ctx = await entrarComo(browser, sql, tid, "professional", bia, nome);
  await sql.end();
  const pro = await ctx.newPage();

  await pro.goto("/clientes");
  await expect(pro.getByText("Cliente da Bia").first()).toBeVisible();
  await expect(pro.getByText("Cliente da Dona")).toHaveCount(0);

  // Dona liga "Profissional vê todos os clientes" em Regras da equipe
  await page.goto("/equipe?regras=1");
  const todas = page.getByRole("switch", { name: "Profissional vê todos os clientes" });
  await expect(todas).toHaveAttribute("aria-checked", "false");
  await todas.click();
  await expect(page.getByText("Cada profissional vê todos os clientes")).toBeVisible();

  await pro.goto("/clientes");
  await expect(pro.getByText("Cliente da Dona").first()).toBeVisible();
  await expect(pro.getByText("Cliente da Bia").first()).toBeVisible();
  await ctx.close();
});

test("dona liga a comissão, define a Bia como parceira com 30% e vê Este mês", async ({ page }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome, bia } = await salaoComBia(page, sql, "17");

  // Salão novo do teste: a comissão começa desligada; confere antes de clicar (o switch alterna)
  await page.goto("/equipe?regras=1");
  const comissao = page.getByRole("switch", { name: "Comissão automática" });
  await expect(comissao).toHaveAttribute("aria-checked", "false");
  await comissao.click();
  await expect(page.getByText("Comissão automática ligada")).toBeVisible();
  await expect(comissao).toHaveAttribute("aria-checked", "true");

  await page.goto("/equipe");
  await page.getByRole("button", { name: new RegExp(nome) }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Editar Vínculo" }).click();
  await sheet.getByRole("radio", { name: /Parceira/ }).check();
  await sheet.getByLabel("Parte do estabelecimento").fill("30");
  await expect(sheet.getByText("fica com 70% do valor recebido de cada atendimento.")).toBeVisible();
  await expect(sheet.getByRole("note")).toContainText("recalcula o mês inteiro");
  await sheet.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByText("Vínculo salvo")).toBeVisible();
  // Salvar volta ao perfil; fechando a folha, a linha já mostra o vínculo novo
  await expect(sheet.getByRole("list", { name: "Cadastro" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: new RegExp(nome) })).toContainText("Parceria · 30%");

  const [p] = await sql`select bond, salon_pct, terms_saved_at from professionals where id = ${bia}`;
  await sql.end();
  expect(p).toMatchObject({ bond: "partner", salon_pct: "30.00" });
  expect(p!.terms_saved_at).not.toBeNull();

  await page.getByRole("button", { name: new RegExp(nome) }).click();
  await sheet.getByRole("button", { name: "Editar Vínculo" }).click();
  const mes = sheet.getByRole("region", { name: /Este mês/ });
  await expect(mes).toContainText(/A pagar a Bia/);
  await expect(mes).toContainText("Parte do estabelecimento (30%)");
});

test("links antigos de Ajustes levam a Equipe e às Regras da equipe com a mesma query", async ({ page }) => {
  await page.goto("/ajustes/equipe?x=1");
  await expect(page).toHaveURL(/\/equipe\?x=1$/);
  await expect(page.getByRole("heading", { name: "Equipe", exact: true })).toBeVisible();
  await page.goto("/ajustes/recursos?y=2");
  await expect(page).toHaveURL(/\/equipe\?regras=1&y=2$/);
});

/* ───────────── clientes por profissional: trazer os contatos ───────────── */

test("dona pede os clientes da Bia; ela vê o aviso no sino e recusa", async ({ page, browser }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome, tid, bia } = await salaoComBia(page, sql, "15");
  const ctx = await entrarComo(browser, sql, tid, "professional", bia, nome);
  await sql.end();

  // Dona: a folha da Bia mostra os números dela e o pedido vale uma vez por semana
  await page.goto("/equipe");
  await page.getByRole("button", { name: new RegExp(nome) }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Abrir Clientes" }).click();
  const clientes = page.getByRole("dialog").getByRole("region", { name: "Clientes" });
  await expect(clientes.getByText("Ainda não")).toBeVisible();
  const pedir = clientes.getByRole("button", { name: "Pedir para trazer os clientes" });
  await pedir.click();
  await expect(clientes.getByText("Pedido enviado", { exact: true })).toBeVisible();
  await pedir.click();
  await expect(page.getByText(/Você já pediu esta semana/)).toBeVisible();

  // Bia: o sino avisa e leva à folha do pedido
  const pro = await ctx.newPage();
  await pro.goto("/clientes");
  await expect(async () => {
    await pro.getByRole("button", { name: /^Notificações/ }).click({ timeout: 1000 });
    await expect(pro.getByRole("dialog", { name: "Notificações" })).toBeVisible({ timeout: 1000 });
  }).toPass();
  await pro.getByText("O salão pediu seus clientes").click();
  await pro.getByRole("button", { name: "Escolher clientes" }).click();
  await expect(pro.getByRole("heading", { name: /pediu seus clientes$/ })).toBeVisible();
  await pro.getByRole("button", { name: "Recusar" }).click();
  await expect(pro).toHaveURL(/\/clientes$/);
  await ctx.close();

  await page.goto("/equipe");
  await page.getByRole("button", { name: new RegExp(nome) }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Abrir Clientes" }).click();
  await expect(page.getByRole("dialog").getByRole("region", { name: "Clientes" }).getByText("Ainda não")).toBeVisible();
});

test("profissional convidada vê o convite de trazer clientes no primeiro acesso, e Agora não segue", async ({
  page,
  browser,
}) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome, tid, bia } = await salaoComBia(page, sql, "16");
  const ctx = await entrarComo(browser, sql, tid, "professional", bia, nome);
  await sql`update memberships set tour_done_at = null, onboarding_done_at = null where professional_id = ${bia}`;
  await sql.end();

  const pro = await ctx.newPage();
  await pro.goto("/primeiro-acesso");
  // Mascote primeiro (cada pessoa escolhe o dela); com o perfil pronto, em seguida vem o convite
  await expect(pro.getByRole("heading", { name: "Escolha seu assistente" })).toBeVisible();
  await pro.getByRole("button", { name: "Pular", exact: true }).click();
  await expect(pro.getByRole("heading", { name: "Quer trazer seus clientes?" })).toBeVisible();
  await pro.getByRole("button", { name: "Agora não" }).click();
  await expect(pro.getByRole("heading", { name: "Quando você atende?" })).toBeVisible();
  await ctx.close();
});

test("celular: Esc no Mais fecha só o menu, e o nome longo não alarga a ficha", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome, bia } = await salaoComBia(page, sql, "14");
  const longo = `${nome.replace(/\s/g, "")}${"x".repeat(60)}`.slice(0, 60);
  await sql`update professionals set display_name = ${longo} where id = ${bia}`;
  await sql.end();

  await page.goto("/equipe");
  await page.getByRole("button", { name: new RegExp(longo) }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: "Mais" }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(sheet.getByRole("list", { name: "Cadastro" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  const scroll = page.getByTestId("team-sheet-scroll");
  expect(await scroll.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
});

test("celular com vidro: cada assunto da ficha abre sem deslocamento lateral", async ({ page, context }) => {
  test.slow();
  // Sem pintar: no CI (sem placa de vídeo) o vidro animando nunca deixa o botão "parado" para o clique
  await motorSemDesenho(context);
  const CONTA = "e2e-vidro-equipe";
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  const { nome, tid } = await salaoComBia(page, sql, "18");
  // A dona do salão passa a ser a conta que vê o Liquid Glass (ADMIN_USER_IDS em playwright.config.ts)
  const sessao = randomUUID().replace(/-/g, "");
  await sql`delete from memberships where user_id = ${CONTA}`;
  await sql`insert into "user" (id, name, email, "emailVerified")
    values (${CONTA}, 'Dona', ${`${CONTA}@e2e.test`}, true) on conflict (id) do nothing`;
  await sql`update memberships set user_id = ${CONTA} where tenant_id = ${tid}`;
  await sql`insert into tenant_features (tenant_id, commission_enabled) values (${tid}, true)
    on conflict (tenant_id) do update set commission_enabled = true`;
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${sessao}, ${CONTA})`;
  await sql.end();
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(sessao).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${sessao}.${sig}`), domain: "localhost", path: "/" },
  ]);

  const sheet = page.getByRole("dialog");
  const scroll = page.getByTestId("team-sheet-scroll");
  // Mede a folha e tudo dentro dela: um elemento largo ou já rolado para o lado aparece aqui
  const semDeslocamento = async (onde: string) => {
    const ruins = await scroll.evaluate((root) => {
      const caixa = root.getBoundingClientRect();
      return [root, ...root.querySelectorAll<HTMLElement>("*")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const rola = ["auto", "scroll", "hidden"].includes(getComputedStyle(el).overflowX);
          if (el === root || rola) if (el.scrollLeft !== 0) return true;
          if (el === root && el.scrollWidth > el.clientWidth) return true;
          // Enfeite de fundo (vazio e solto) vaza de propósito e é cortado pelo cartão
          if (getComputedStyle(el).position === "absolute" && !el.textContent?.trim() && !el.matches("button, input"))
            return false;
          return r.width > 1 && (r.left < caixa.left - 1 || r.right > caixa.right + 1);
        })
        .map((el) => `${el.tagName}.${el.getAttribute("class")} ${Math.round(el.getBoundingClientRect().left)}`)
        .slice(0, 8);
    });
    expect(ruins, onde).toEqual([]);
  };

  for (const width of [360, 390]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/equipe");
    await page.getByRole("button", { name: new RegExp(nome) }).click();
    await expect(sheet.getByRole("list", { name: "Cadastro" })).toBeVisible();
    await semDeslocamento(`perfil ${width}`);
    // "Papel" só existe para quem já entrou no app; a Bia deste teste ainda não
    for (const assunto of ["Nome e cor", "Horários", "Vínculo", "Como recebe"]) {
      await sheet.getByRole("button", { name: `Editar ${assunto}` }).click();
      await expect(sheet.getByRole("list", { name: "Cadastro" })).toHaveCount(0);
      if (assunto === "Como recebe") {
        await sheet.getByRole("radio", { name: "Pix", exact: true }).click();
        await sheet.getByLabel(/Chave/).first().fill("x".repeat(65) + "@exemplo.com");
      }
      await semDeslocamento(`${assunto} ${width}`);
      await page.screenshot({ path: `test-results/ficha/${assunto.replaceAll(" ", "-")}-${width}.png` });
      await page.goto("/equipe");
      await page.getByRole("button", { name: new RegExp(nome) }).click();
    }
  }
});
