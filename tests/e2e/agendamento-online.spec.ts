import { createHash, randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { lastCodeSentTo } from "./fake-whatsapp";
import { test as authed } from "./fixtures";

// Servidor de produção com vários navegadores em paralelo: as ações do servidor demoram mais que os 5 s padrão
const expect = baseExpect.configure({ timeout: 15_000 });

// Página pública /s/<nome>: o cliente marca sozinho, sem login. O código do WhatsApp vem do WhatsApp falso do
// servidor de teste (tests/e2e/fake-whatsapp.ts). Cada teste cria o próprio estabelecimento (slug único) e o apaga no fim.

const TZ = "America/Sao_Paulo";
const dayStr = (offset: number) => {
  const d = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
};
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

type Seed = { whatsapp?: boolean; needsOk?: boolean; hours?: boolean; on?: boolean; waitlist?: boolean; mercadopago?: boolean };
let sql: ReturnType<typeof postgres>;
const created: string[] = [];

test.beforeAll(() => {
  sql = postgres(process.env.DATABASE_URL!, { max: 2 });
});
test.afterEach(async () => {
  while (created.length) await sql`delete from tenants where id = ${created.pop()!}`;
});
test.afterAll(async () => {
  await sql.end();
});

/** Estabelecimento com o link ligado, um serviço comum e outro que pede sinal. */
async function seed(o: Seed = {}) {
  const slug = `ana-${randomUUID().slice(0, 8)}`;
  const [t] = await sql`insert into tenants (name, business_phone, whatsapp_instance, public_slug, public_booking_on, public_needs_ok, public_waitlist_on, public_pay_full)
    values ('Studio Ana', '+5511987654321', ${o.whatsapp === false ? null : `e2e-${slug}`}, ${slug}, ${o.on !== false}, ${o.needsOk ?? false}, ${o.waitlist !== false}, ${o.mercadopago ?? false})
    returning id`;
  created.push(t.id);
  await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${t.id}, 'Limpeza de pele', 60, 12000)`;
  await sql`insert into services (tenant_id, name, duration_min, price_cents, deposit_required) values (${t.id}, 'Peeling', 90, 20000, true)`;
  // Sem expediente cadastrado o app usa o padrão; "sem horário" = só domingo, 30 min (serviço de 60 min não cabe)
  if (o.hours === false) await sql`insert into working_hours (tenant_id, weekday, opens, closes) values (${t.id}, 0, '09:00', '09:30')`;
  else
    for (let wd = 0; wd < 7; wd++)
      await sql`insert into working_hours (tenant_id, weekday, opens, closes) values (${t.id}, ${wd}, '09:00', '18:00')`;
  // Mercado Pago conectado (sem chamar o Mercado Pago: o link de pagamento só grava a cobrança no banco)
  if (o.mercadopago) {
    await sql`update tenants set deposit_mode = 'mercadopago', deposit_pct = 30 where id = ${t.id}`;
    await sql`insert into payment_accounts (tenant_id, mp_user_id, access_token, live_mode, expires_at)
      values (${t.id}, ${`mp-${slug}`}, 'x', false, now() + interval '30 days')`;
  }
  return { id: t.id as string, slug };
}

/** Tira o print do celular (só no projeto iphone e com E2E_SHOTS=1) para a revisão visual. */
async function shot(page: Page, name: string) {
  if (!process.env.E2E_SHOTS || (page.viewportSize()?.width ?? 0) >= 600) return;
  await page.screenshot({ path: `.superpowers/sdd/2026-12-10-agendamento-online-v2/task-8-${name}.png`, scale: "css" });
}

/** Agenda amanhã 09:00 pelo caminho completo (1ª vez no celular, "Lembrar neste celular" marcado) e devolve o telefone. */
async function bookFirstTime(page: Page, slug: string, who = "Bia Souza") {
  const phone = await identify(page);
  await pickSlot(page, slug);
  await verifyPhone(page, phone);
  await page.getByLabel("Seu nome").fill(who);
  await page.getByRole("button", { name: "Agendar" }).click();
  await expect(page.getByRole("heading", { name: "Agendamento confirmado" })).toBeVisible();
  return phone;
}

/** Telefone e IP únicos por teste: o limite de códigos é por telefone e por IP, por hora. */
async function identify(page: Page) {
  const n = String(Math.floor(Math.random() * 90_000_000) + 10_000_000);
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.${n.slice(0, 2)}.${n.slice(2, 4)}.${n.slice(4, 6)}` });
  return { masked: `(11) 9${n.slice(0, 4)}-${n.slice(4, 8)}`, e164: `+55119${n}` };
}

/** Escolhe o dia (hoje + offset) na lista de dias. */
async function pickDay(page: Page, offset: number) {
  const [, m, d] = dayStr(offset).split("-");
  await page.getByRole("button", { name: new RegExp(`${d}/${m}`) }).click();
}

/** Serviço → amanhã 09:00 → Continuar. */
async function pickSlot(page: Page, slug: string) {
  await page.goto(`/s/${slug}`);
  await expect(page.getByRole("heading", { name: "Escolha o serviço" })).toBeVisible();
  await page.getByRole("button", { name: /Limpeza de pele/ }).click();
  await expect(page.getByRole("heading", { name: /Limpeza de pele · 60 min/ })).toBeVisible();
  const [, m, d] = dayStr(1).split("-");
  await page.getByRole("button", { name: new RegExp(`${d}/${m}`) }).click();
  await page.getByRole("button", { name: "09:00", exact: true }).click();
  await page.getByRole("button", { name: "Continuar" }).click();
}

/** Telefone → código lido do WhatsApp falso → Confirmar. */
async function verifyPhone(page: Page, phone: { masked: string; e164: string }) {
  await page.getByLabel("Seu WhatsApp").fill(phone.masked);
  await page.getByRole("button", { name: "Enviar código" }).click();
  await expect(page.getByLabel(/Código que chegou/)).toBeVisible();
  await expect.poll(() => lastCodeSentTo(phone.e164)).not.toBeNull();
  await page.getByLabel(/Código que chegou/).fill(lastCodeSentTo(phone.e164)!);
  await page.getByRole("button", { name: "Confirmar" }).click();
}

test.describe("link público de agendamento", () => {
  test("início anônimo: lista de serviços com ícone, sem 'Olá'", async ({ page }) => {
    const { slug } = await seed();
    await page.goto(`/s/${slug}`);
    await expect(page.getByRole("heading", { name: "Escolha o serviço" })).toBeVisible();
    await expect(page.getByText(/^Olá,/)).toHaveCount(0);
    await shot(page, "inicio-anonimo");
  });

  test("equipe: escolhe com quem, vê o preço dele e o horário entra na agenda dele", async ({ page }) => {
    const { id, slug } = await seed();
    const [ana] = await sql`insert into professionals (tenant_id, display_name, position) values (${id}, 'Ana', 0) returning id`;
    const [bia] = await sql`insert into professionals (tenant_id, display_name, position) values (${id}, 'Bia', 1) returning id`;
    const [svc] = await sql`select id from services where tenant_id = ${id} and name = 'Limpeza de pele'`;
    await sql`insert into service_professionals (tenant_id, service_id, professional_id, price_cents) values (${id}, ${svc.id}, ${bia.id}, 15000)`;
    for (const p of [ana, bia])
      for (let wd = 0; wd < 7; wd++)
        await sql`insert into working_hours (tenant_id, professional_id, weekday, opens, closes) values (${id}, ${p.id}, ${wd}, '09:00', '18:00') on conflict do nothing`;

    const phone = await identify(page);
    await page.goto(`/s/${slug}`);
    await expect(page.getByRole("button", { name: /Limpeza de pele.*a partir de/ })).toBeVisible();
    await page.getByRole("button", { name: /Limpeza de pele/ }).click();
    const who = page.getByRole("group", { name: "Com quem" });
    await expect(who.getByRole("button", { name: "Sem preferência" })).toHaveAttribute("aria-pressed", "true");
    await pickDay(page, 1);
    await page.getByRole("button", { name: "09:00", exact: true }).click();
    // Trocar de profissional mantém o dia e o horário que ele também tem livre
    await who.getByRole("button", { name: /Bia/ }).click();
    await expect(page.getByRole("button", { name: "09:00", exact: true })).toHaveAttribute("aria-pressed", "true");
    if (process.env.E2E_SHOTS_DIR) await page.screenshot({ path: `${process.env.E2E_SHOTS_DIR}/com-quem-${page.viewportSize()?.width}.png` });
    await page.getByRole("button", { name: "Continuar" }).click();
    await verifyPhone(page, phone);
    await expect(page.getByText(/60 min · com Bia/)).toBeVisible();
    await page.getByLabel("Seu nome").fill("Carla Dias");
    await page.getByRole("button", { name: "Agendar" }).click();
    await expect(page.getByText(/com Bia · Studio Ana/)).toBeVisible();
    const [row] = await sql`select professional_id, price_cents from appointments where tenant_id = ${id}`;
    expect(row).toEqual({ professional_id: bia.id, price_cents: 15000 });
    await page.goto(`/s/${slug}`);
    await expect(page.getByText(/Limpeza de pele com Bia/)).toBeVisible();
  });

  test("lembra o celular: Olá, próximo horário, agenda sem código, 'Não é você?' volta a pedir telefone", async ({ page }) => {
    const { id, slug } = await seed();
    const phone = await bookFirstTime(page, slug);
    await expect(page.getByLabel("Seu nome")).toHaveCount(0);
    const [dev] = await sql`select count(*)::int as n from public_booking_devices where tenant_id = ${id}`;
    expect(dev.n).toBe(1);

    // Visitas já feitas (3): o início mostra as 2 últimas e "Ver todas (3)" abre a lista inteira
    const [svc] = await sql`select id from services where tenant_id = ${id} and name = 'Limpeza de pele'`;
    const [cli] = await sql`select id from clients where tenant_id = ${id} and phone_e164 = ${phone.e164}`;
    for (const back of [10, 20, 30])
      await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
        values (${id}, ${cli.id}, ${svc.id}, now() - ${`${back} days`}::interval, now() - ${`${back} days`}::interval + interval '1 hour', 12000, 'done')`;

    await page.goto(`/s/${slug}`);
    await expect(page.getByRole("heading", { name: "Olá, Bia" })).toBeVisible();
    await expect(page.getByText("Seu próximo horário")).toBeVisible();
    await expect(page.getByText("Suas visitas")).toBeVisible();
    await expect(page.getByRole("button", { name: "Repetir" })).toHaveCount(2);
    await shot(page, "inicio-identificado");
    await page.getByRole("button", { name: "Ver todas (3)" }).click();
    await expect(page.getByRole("dialog", { name: "Suas visitas" }).getByRole("button", { name: "Repetir" })).toHaveCount(3);
    await page.keyboard.press("Escape");

    // "Repetir" abre o dia do serviço; agenda sem pedir telefone nem código
    await page.getByRole("button", { name: "Repetir" }).first().click();
    await expect(page.getByRole("heading", { name: /Limpeza de pele · 60 min/ })).toBeVisible();
    await pickDay(page, 1);
    await page.getByRole("button", { name: "11:00", exact: true }).click();
    await shot(page, "horario");
    await page.getByRole("button", { name: /^Continuar/ }).click();
    await expect(page.getByRole("heading", { name: "Confirmar", level: 2 })).toBeVisible();
    await expect(page.getByLabel("Seu WhatsApp")).toHaveCount(0);
    await page.getByRole("button", { name: "Agendar" }).click();
    await expect(page.getByRole("heading", { name: "Agendamento confirmado" })).toBeVisible();

    // "Não é você?" esquece o aparelho: volta ao início anônimo e o telefone é pedido de novo
    await page.goto(`/s/${slug}`);
    await page.getByRole("button", { name: "Não é você?" }).click();
    await expect(page.getByText(/^Olá,/)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Escolha o serviço" })).toBeVisible();
    await page.getByRole("button", { name: /Limpeza de pele/ }).click();
    await pickDay(page, 2);
    await page.getByRole("button", { name: "14:00", exact: true }).click();
    await page.getByRole("button", { name: /^Continuar/ }).click();
    await expect(page.getByLabel("Seu WhatsApp")).toBeVisible();
    const [after] = await sql`select count(*)::int as n from public_booking_devices where tenant_id = ${id}`;
    expect(after.n).toBe(0);
  });

  test("sem marcar 'Lembrar neste celular' o aparelho não fica salvo", async ({ page }) => {
    const { id, slug } = await seed();
    const phone = await identify(page);
    await pickSlot(page, slug);
    await page.getByLabel("Seu WhatsApp").fill(phone.masked);
    await page.getByRole("button", { name: "Enviar código" }).click();
    await expect(page.getByLabel("Lembrar neste celular")).toBeChecked();
    await page.getByLabel("Lembrar neste celular").uncheck();
    await expect.poll(() => lastCodeSentTo(phone.e164)).not.toBeNull();
    await page.getByLabel(/Código que chegou/).fill(lastCodeSentTo(phone.e164)!);
    await page.getByRole("button", { name: "Confirmar" }).click();
    await page.getByLabel("Seu nome").fill("Gabi Nunes");
    await page.getByRole("button", { name: "Agendar" }).click();
    await expect(page.getByRole("heading", { name: "Agendamento confirmado" })).toBeVisible();
    const [dev] = await sql`select count(*)::int as n from public_booking_devices where tenant_id = ${id}`;
    expect(dev.n).toBe(0);
    await page.goto(`/s/${slug}`);
    await expect(page.getByText(/^Olá,/)).toHaveCount(0);
  });

  test("convite ?servico&dia&hora: horário livre já vem marcado; ocupado mostra 'Esse horário já foi pego' e os horários", async ({ page }) => {
    const { id, slug } = await seed();
    const [svc] = await sql`select id from services where tenant_id = ${id} and name = 'Limpeza de pele'`;
    const url = (hora: string) => `/s/${slug}?servico=${svc.id}&dia=${dayStr(1)}&hora=${hora}`;
    await page.goto(url("09:00"));
    await expect(page.getByRole("heading", { name: /Limpeza de pele · 60 min/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "09:00", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: /^Continuar · .* às 09:00$/ })).toBeEnabled();

    const [cli] = await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Outra Pessoa', '+5511900000098') returning id`;
    await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
      values (${id}, ${cli.id}, ${svc.id}, ${`${dayStr(1)}T09:00:00-03:00`}, ${`${dayStr(1)}T10:00:00-03:00`}, 12000, 'confirmed')`;
    await page.goto(url("09:00"));
    await expect(page.locator('p[role="alert"]')).toHaveText("Esse horário já foi pego");
    await expect(page.getByRole("button", { name: "11:00", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "09:00", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Escolha um horário" })).toBeDisabled();
  });

  test("fila: o cartão aparece mesmo com vagas quando a fila está ligada, e some quando está desligada", async ({ page }) => {
    const on = await seed();
    await page.goto(`/s/${on.slug}`);
    await page.getByRole("button", { name: /Limpeza de pele/ }).click();
    // Amanhã: depois das 9h o horário de hoje já passou
    await pickDay(page, 1);
    await expect(page.getByRole("button", { name: "09:00", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Não achou um bom horário\?/ })).toBeVisible();

    const off = await seed({ waitlist: false });
    await page.goto(`/s/${off.slug}`);
    await page.getByRole("button", { name: /Limpeza de pele/ }).click();
    await pickDay(page, 1);
    await expect(page.getByRole("button", { name: "09:00", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /Não achou um bom horário/ })).toHaveCount(0);

    // Sem vaga e fila desligada: nada de botão da lista, só o caminho do WhatsApp
    const none = await seed({ hours: false, waitlist: false });
    await page.goto(`/s/${none.slug}`);
    await page.getByRole("button", { name: /Limpeza de pele/ }).click();
    await expect(page.getByRole("heading", { name: "Sem horário nos próximos 14 dias" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Entrar na lista de espera" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Chamar no WhatsApp" })).toBeVisible();
  });

  test("pagar pelo link: opções, 'Pagamento seguro pelo Mercado Pago' e abre a página de pagamento", async ({ page }) => {
    const { id, slug } = await seed({ mercadopago: true });
    const phone = await identify(page);
    await pickSlot(page, slug);
    await verifyPhone(page, phone);
    await page.getByLabel("Seu nome").fill("Helena Prado");
    await expect(page.getByRole("group", { name: "Como quer pagar?" })).toBeVisible();
    await expect(page.getByText("Pagamento seguro pelo Mercado Pago")).toBeVisible();
    await expect(page.getByRole("radio", { name: /No atendimento/ })).toBeChecked();
    await page.getByRole("radio", { name: /Tudo agora/ }).check();
    await expect(page.getByRole("button", { name: "Ir para o pagamento" })).toBeVisible();
    await shot(page, "confirmar-pagamento");
    await page.getByRole("button", { name: "Ir para o pagamento" }).click();
    await expect(page).toHaveURL(/\/p\//);
    const [a] = await sql`select status, deposit_requested_cents, public_hold_until from appointments where tenant_id = ${id}`;
    expect(a).toMatchObject({ status: "pending_confirmation", deposit_requested_cents: 12000 });
    expect(a.public_hold_until).not.toBeNull();
  });

  test("serviço com sinal e Mercado Pago: agenda pelo link com 'Sinal agora'", async ({ page }) => {
    const { slug } = await seed({ mercadopago: true });
    await page.goto(`/s/${slug}`);
    await expect(page.getByRole("link", { name: "Chame no WhatsApp" })).toHaveCount(0);
    await page.getByRole("button", { name: /Peeling/ }).click();
    await pickDay(page, 1);
    await page.getByRole("button", { name: "09:00", exact: true }).click();
    await page.getByRole("button", { name: /^Continuar/ }).click();
    const phone = await identify(page);
    await verifyPhone(page, phone);
    await page.getByLabel("Seu nome").fill("Iara Costa");
    await expect(page.getByRole("radio", { name: /Sinal agora/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /No atendimento/ })).toHaveCount(0);
    await expect(page.getByText("Pagamento seguro pelo Mercado Pago")).toBeVisible();
  });

  test("serviço com sinal no Pix próprio: 'Sinal agora', tela com o código e o prazo, e de novo ao voltar", async ({ page }) => {
    const { id, slug } = await seed();
    await sql`update tenants set pix_key = 'pix@studio.com', deposit_pct = 30 where id = ${id}`;
    await page.goto(`/s/${slug}`);
    await page.getByRole("button", { name: /Peeling/ }).click();
    await pickDay(page, 1);
    await page.getByRole("button", { name: "09:00", exact: true }).click();
    await page.getByRole("button", { name: /^Continuar/ }).click();
    const phone = await identify(page);
    await verifyPhone(page, phone);
    await page.getByLabel("Seu nome").fill("Joana Prado");
    await expect(page.getByRole("radio", { name: /Sinal agora/ })).toBeChecked();
    await expect(page.getByText("Pix · garante o horário")).toBeVisible();
    await expect(page.getByText("Pagamento seguro pelo Mercado Pago")).toHaveCount(0);
    await page.getByRole("button", { name: "Ir para o pagamento" }).click();
    await expect(page.getByRole("heading", { name: "Falta o sinal" })).toBeVisible();
    await expect(page.getByText(/Horário guardado para você até/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Copiar código Pix" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Enviar comprovante" })).toBeVisible();
    await shot(page, "pix");
    const [a] = await sql`select status, deposit_requested_cents, public_hold_until from appointments where tenant_id = ${id}`;
    expect(a).toMatchObject({ status: "pending_confirmation", deposit_requested_cents: 6000 });
    expect(a.public_hold_until).not.toBeNull();

    // Fechou a tela do Pix: ao voltar pelo link, o código está no próximo horário
    await page.goto(`/s/${slug}`);
    await expect(page.getByText("Aguardando pagamento")).toBeVisible();
    await expect(page.getByRole("button", { name: "Copiar código Pix" })).toBeVisible();
  });

  test("cliente nova: serviço, dia, horário, telefone, código, nome e aniversário → confirmado", async ({ page }) => {
    const { id, slug } = await seed();
    const phone = await identify(page);
    await pickSlot(page, slug);
    await verifyPhone(page, phone);
    await expect(page.getByRole("heading", { name: "Confirmar", level: 2 })).toBeVisible();
    await page.getByLabel("Seu nome").fill("Bia Souza");
    await page.getByLabel(/Aniversário/).fill("0512");
    await page.getByRole("button", { name: "Agendar" }).click();
    await expect(page.getByRole("heading", { name: "Agendamento confirmado" })).toBeVisible();
    await expect(page.getByText(/às 9h/)).toBeVisible();
    await expect(page.getByText(/Você recebe a confirmação no seu WhatsApp/)).toBeVisible();

    const [a] = await sql`select a.status, a.booked_via, c.name, c.birth_day, c.birth_month, c.phone_e164
      from appointments a join clients c on c.id = a.client_id where a.tenant_id = ${id}`;
    expect(a).toMatchObject({ status: "confirmed", booked_via: "public", name: "Bia Souza", birth_day: 5, birth_month: 12, phone_e164: phone.e164 });
  });

  test("estabelecimento que pede ok: 'Aguardando o ok do estabelecimento'", async ({ page }) => {
    const { id, slug } = await seed({ needsOk: true });
    const phone = await identify(page);
    await pickSlot(page, slug);
    await verifyPhone(page, phone);
    await page.getByLabel("Seu nome").fill("Carla Dias");
    await page.getByRole("button", { name: "Agendar" }).click();
    await expect(page.getByRole("heading", { name: "Aguardando o ok do estabelecimento" })).toBeVisible();
    const [a] = await sql`select status from appointments where tenant_id = ${id}`;
    expect(a.status).toBe("pending_confirmation");
  });

  test("cliente que já agendou antes não vê o campo de nome", async ({ page }) => {
    const { id, slug } = await seed();
    const phone = await identify(page);
    await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Dani Antiga', ${phone.e164})`;
    await pickSlot(page, slug);
    await verifyPhone(page, phone);
    await expect(page.getByText("Olá, Dani!")).toBeVisible();
    await expect(page.getByLabel("Seu nome")).toHaveCount(0);
    await page.getByRole("button", { name: "Agendar" }).click();
    await expect(page.getByRole("heading", { name: "Agendamento confirmado" })).toBeVisible();
  });

  test("sem horário nos 14 dias: lista de espera pelo mesmo telefone e código", async ({ page }) => {
    const { id, slug } = await seed({ hours: false });
    const phone = await identify(page);
    await page.goto(`/s/${slug}`);
    await page.getByRole("button", { name: /Limpeza de pele/ }).click();
    await expect(page.getByRole("heading", { name: "Sem horário nos próximos 14 dias" })).toBeVisible();
    await page.getByRole("button", { name: "Entrar na lista de espera" }).click();
    await verifyPhone(page, phone);
    await expect(page.getByRole("heading", { name: "Lista de espera" })).toBeVisible();
    await page.getByRole("button", { name: "Sex" }).click();
    await page.getByRole("button", { name: "Tarde" }).click();
    await page.getByLabel("Seu nome").fill("Eva Lima");
    await page.getByRole("button", { name: "Entrar na lista de espera" }).click();
    await expect(page.getByRole("heading", { name: "Você está na lista de espera" })).toBeVisible();

    const [w] = await sql`select weekdays, shifts, source from waitlist_entries where tenant_id = ${id}`;
    expect(w).toMatchObject({ weekdays: [5], shifts: ["tarde"], source: "public" });
  });

  test("horário ocupado: volta à lista atualizada sem pedir telefone e código de novo", async ({ page }) => {
    const { id, slug } = await seed();
    const phone = await identify(page);
    await pickSlot(page, slug);
    await verifyPhone(page, phone);
    await page.getByLabel("Seu nome").fill("Flávia Reis");

    // Outro cliente pegou o horário (amanhã 09:00, fuso do estabelecimento) enquanto ela preenchia
    const [svc] = await sql`select id from services where tenant_id = ${id} and name = 'Limpeza de pele'`;
    const [cli] = await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Outra Pessoa', '+5511900000099') returning id`;
    await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
      values (${id}, ${cli.id}, ${svc.id}, ${`${dayStr(1)}T09:00:00-03:00`}, ${`${dayStr(1)}T10:00:00-03:00`}, 12000, 'confirmed')`;

    await page.getByRole("button", { name: "Agendar" }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText("Esse horário acabou de ser ocupado. Escolha outro.");
    await expect(page.getByRole("heading", { name: /Limpeza de pele · 60 min/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "09:00", exact: true })).toHaveCount(0);

    // Escolhe outro horário e agenda: o telefone confirmado (ticket) segue valendo
    await page.getByRole("button", { name: "11:00", exact: true }).click();
    await page.getByRole("button", { name: "Continuar" }).click();
    await expect(page.getByRole("heading", { name: "Confirmar", level: 2 })).toBeVisible();
    await expect(page.getByLabel("Seu WhatsApp")).toHaveCount(0);
    await page.getByRole("button", { name: "Agendar" }).click();
    await expect(page.getByRole("heading", { name: "Agendamento confirmado" })).toBeVisible();
    await expect(page.getByText(/às 11h/)).toBeVisible();
  });

  test("serviço com sinal leva ao WhatsApp do estabelecimento (wa.me), sem agendar aqui", async ({ page }) => {
    const { slug } = await seed();
    await page.goto(`/s/${slug}`);
    const link = page.getByRole("link", { name: "Chame no WhatsApp" });
    await expect(link).toHaveAttribute("href", /^https:\/\/wa\.me\/5511987654321\?text=/);
    await expect(page.getByRole("button", { name: /Peeling/ })).toHaveCount(0);
  });

  test("código errado mostra erro e permite tentar de novo", async ({ page }) => {
    const { slug } = await seed();
    const phone = await identify(page);
    await pickSlot(page, slug);
    await page.getByLabel("Seu WhatsApp").fill(phone.masked);
    await page.getByRole("button", { name: "Enviar código" }).click();
    await page.getByLabel(/Código que chegou/).fill("000000");
    await page.getByRole("button", { name: "Confirmar" }).click();
    await expect(page.locator('p[role="alert"]')).toContainText("Código incorreto ou vencido");
    await expect(page.getByRole("button", { name: "Confirmar" })).toBeVisible();
  });

  test("limite de códigos: 'Muitos pedidos. Tente de novo mais tarde.'", async ({ page }) => {
    const { id, slug } = await seed();
    const phone = await identify(page);
    // 3 pedidos já feitos nesta hora para este telefone: o próximo passa do limite
    // A chave usa a forma canônica do número (com e sem o nono dígito dividem a cota): grava as duas formas
    const noNine = phone.e164.replace(/^(\+55\d{2})9(\d{8})$/, "$1$2");
    for (const form of new Set([phone.e164, noNine]))
      await sql`insert into public_booking_attempts (key_hash, hour, count)
        values (${sha256(`phone:${id}:${form}`)}, date_trunc('hour', now()), 3)`;
    await pickSlot(page, slug);
    await page.getByLabel("Seu WhatsApp").fill(phone.masked);
    await page.getByRole("button", { name: "Enviar código" }).click();
    await expect(page.locator('p[role="alert"]')).toHaveText("Muitos pedidos. Tente de novo mais tarde.");
  });

  test("WhatsApp do estabelecimento fora do ar: indisponível, com 'Chamar no WhatsApp'", async ({ page }) => {
    const { slug } = await seed({ whatsapp: false });
    const phone = await identify(page);
    await pickSlot(page, slug);
    await page.getByLabel("Seu WhatsApp").fill(phone.masked);
    await page.getByRole("button", { name: "Enviar código" }).click();
    await expect(page.getByRole("heading", { name: "Agendamento online indisponível no momento" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Chamar no WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/5511987654321/);
  });

  test("endereço inexistente ou link desligado: página 404 (sem revelar qual dos dois)", async ({ page }) => {
    const off = await seed({ on: false });
    for (const slug of ["nao-existe-mesmo", off.slug]) {
      await page.goto(`/s/${slug}`);
      await expect(page.getByRole("heading", { name: "Link não encontrado" })).toBeVisible();
      // Com a página em streaming (cacheComponents) o status HTTP já saiu 200; o Next marca noindex ao achar o 404
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
      await expect(page.getByRole("button", { name: /Limpeza de pele/ })).toHaveCount(0);
    }
  });

  test("não é indexada e o título leva o nome do estabelecimento", async ({ page }) => {
    const { slug } = await seed();
    await page.goto(`/s/${slug}`);
    await expect(page).toHaveTitle(/Studio Ana/);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  });
});

// Ajustes > Agendamento online (dona logada): chave no cartão e folha "Como funciona"
authed.describe("Ajustes > Agendamento online", () => {
  /** Liga o link no estúdio da sessão atual (a fixture cria usuário e estúdio) e devolve o id. */
  async function enableLink(page: Page) {
    const cookie = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token")!;
    const token = decodeURIComponent(cookie.value).split(".")[0];
    const [m] = await sql`select m.tenant_id from memberships m join session s on s."userId" = m.user_id where s.token = ${token}`;
    const slug = `ana-${randomUUID().slice(0, 8)}`;
    await sql`update tenants set whatsapp_instance = ${`e2e-${slug}`}, public_slug = ${slug}, public_booking_on = true where id = ${m.tenant_id}`;
    await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${m.tenant_id}, 'Limpeza de pele', 60, 12000)`;
    return slug;
  }

  authed("chave desliga com aviso e a folha Como funciona salva o período de 30 dias", async ({ page }) => {
    await enableLink(page);
    await page.goto("/ajustes/agendamento");
    await expect(page.getByRole("heading", { name: "Agendamento online", level: 2 })).toBeVisible();
    const key = page.getByRole("switch", { name: "Agendamento online" });
    await expect(key).toBeChecked();

    await key.click();
    await expect(page.getByText("Agendamento online desligado")).toBeVisible();
    await expect(key).not.toBeChecked();
    // Religar confere o WhatsApp ao vivo (no teste a instância não existe): recusa com a mensagem do catálogo e a chave volta
    await key.click();
    await expect(page.getByText(/Conecte o WhatsApp para ligar|Não conseguimos falar com o WhatsApp/).first()).toBeVisible();
    await expect(key).not.toBeChecked();

    await page.getByRole("button", { name: "Editar" }).click();
    for (const title of [
      "Quando o horário vale",
      "Agenda aberta para os próximos",
      "Pagamento pelo link",
      "Fila de espera",
      "Serviços no link",
    ])
      await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByRole("button", { name: "Conectar Mercado Pago" }).or(page.getByRole("link", { name: "Conectar Mercado Pago" }))).toBeVisible();

    await page.getByRole("button", { name: "30 dias" }).click();
    await page.getByRole("button", { name: "Salvar" }).click();
    await expect(page.getByText("Próximos 30 dias")).toBeVisible();
  });

  authed("sino: Aprovar abre a folha, mostra por onde recebe e aprova com sinal", async ({ page }) => {
    await enableLink(page);
    const cookie = (await page.context().cookies()).find((c) => c.name === "better-auth.session_token")!;
    const token = decodeURIComponent(cookie.value).split(".")[0];
    const [m] = await sql`select m.tenant_id from memberships m join session s on s."userId" = m.user_id where s.token = ${token}`;
    const tid = m.tenant_id as string;
    await sql`update tenants set public_needs_ok = true, deposit_mode = 'pix_key', pix_key = null, deposit_pct = 30 where id = ${tid}`;
    const [svc] = await sql`select id from services where tenant_id = ${tid} limit 1`;
    const [cli] = await sql`insert into clients (tenant_id, name, phone_e164) values (${tid}, 'Ana Souza', '+5511987654321') returning id`;
    const starts = new Date(Date.now() + 2 * 86_400_000);
    starts.setUTCHours(17, 0, 0, 0);
    const [appt] = await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status, booked_via, awaiting_owner)
      values (${tid}, ${cli.id}, ${svc.id}, ${starts}, ${new Date(starts.getTime() + 3_600_000)}, 12000, 'pending_confirmation', 'public', true) returning id`;

    await page.addInitScript(() =>
      localStorage.setItem("mimo:install-nudge", new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date())),
    );
    const openApprove = async () => {
      await page.goto("/agenda");
      const bell = page.getByRole("dialog", { name: "Notificações" });
      // Antes da hidratação o toque não abre o diálogo: repete até abrir (se abriu com atraso, não toca de novo por baixo dele)
      await expect(async () => {
        if (!(await bell.isVisible())) await page.getByRole("button", { name: /^Notificações/ }).click({ timeout: 1000 });
        await expect(bell).toBeVisible({ timeout: 1000 });
      }).toPass();
      await bell.getByRole("button", { name: /Pedido pelo link/ }).click();
      await bell.getByRole("button", { name: "Aprovar", exact: true }).click();
    };
    await openApprove();
    const sheet = page.getByRole("dialog", { name: /Pedido pelo link/ });
    await expect(sheet.getByText("Ana Souza")).toBeVisible();
    await expect(sheet.getByRole("radio", { name: /Não pedir/ })).toBeChecked();
    // Chave Pix sem chave cadastrada: sinal e total ficam travados com o aviso e o atalho para Pagamentos
    await expect(sheet.getByRole("radio", { name: /Sinal/ })).toBeDisabled();
    await expect(sheet.getByText("Sem forma de receber")).toBeVisible();
    await expect(sheet.getByRole("link", { name: "Cadastrar" })).toHaveAttribute("href", "/pagamentos?aba=configurar");

    await sql`update tenants set pix_key = '11987654321' where id = ${tid}`;
    await openApprove();
    await sheet.getByRole("radio", { name: /Sinal/ }).click();
    await expect(sheet.getByText(/Recebe na sua chave Pix/)).toBeVisible();
    await expect(sheet.getByLabel("Valor do sinal em reais")).toHaveValue("36,00");
    if (process.env.E2E_SHOTS && (page.viewportSize()?.width ?? 0) < 600) await page.screenshot({ path: ".superpowers/sdd/2026-12-10-agendamento-online-v2/task-6-approve.png" });
    await sheet.getByRole("radio", { name: /Valor total/ }).click();
    await sheet.getByRole("button", { name: "Aprovar", exact: true }).click();
    // O sino volta com o card resolvido
    await expect(page.getByRole("dialog", { name: "Notificações" }).getByText(/^Pedido aprovado/)).toBeVisible();
    await expect
      .poll(async () => (await sql`select status, awaiting_owner, deposit_requested_cents from appointments where id = ${appt.id}`)[0])
      .toMatchObject({ status: "pending_confirmation", awaiting_owner: false, deposit_requested_cents: 12000 });
  });
});
