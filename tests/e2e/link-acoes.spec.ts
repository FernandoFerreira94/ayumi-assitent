import { createHash, randomBytes, randomUUID } from "node:crypto";
import { expect as baseExpect, test, type Page } from "@playwright/test";
import postgres from "postgres";

// Servidor de produção com vários navegadores em paralelo: as ações do servidor demoram mais que os 5 s padrão
const expect = baseExpect.configure({ timeout: 15_000 });

// Ações do cliente no link /s/<nome>: remarcar, trocar serviço e pedir cancelamento. O celular já vem lembrado
// (aparelho gravado no banco + cookie). Cada teste cria o próprio salão e telefone: há limite de 5 mudanças por hora.

const TZ = "America/Sao_Paulo";
const DOW = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dayStr = (offset: number) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(Date.now() + offset * 86_400_000));
const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const dow = (date: string) => DOW[new Date(`${date}T12:00:00Z`).getUTCDay()];
const at = (offset: number, time: string) => new Date(`${dayStr(offset)}T${time}:00-03:00`);
/** "ter, 29/12 às 10:30", como na situação do horário e no resumo das folhas. */
const short = (offset: number, time: string) => `${dow(dayStr(offset))}, ${dayMonth(dayStr(offset))} às ${time}`;
/** "Ter, 29/12 · 10:30", como no cartão roxo. */
const cardWhen = (offset: number, time: string) => {
  const d = dow(dayStr(offset));
  return `${d[0].toUpperCase()}${d.slice(1)}, ${dayMonth(dayStr(offset))} · ${time}`;
};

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

/** Salão com o link ligado e expediente das 9h às 18h todos os dias. */
async function seed() {
  const slug = `ana-${randomUUID().slice(0, 8)}`;
  const [t] = await sql`insert into tenants (name, business_phone, whatsapp_instance, public_slug, public_booking_on, address, address_district, address_city, instagram)
    values ('Studio Ana', '+5511987654321', ${`e2e-${slug}`}, ${slug}, true, 'Rua das Flores, 120, Centro, São José dos Campos - SP', 'Centro', 'São José dos Campos', 'studioana')
    returning id`;
  const id = t.id as string;
  created.push(id);
  const service = async (name: string, min: number, cents: number, deposit = false) => {
    const [s] = await sql`insert into services (tenant_id, name, duration_min, price_cents, deposit_required)
      values (${id}, ${name}, ${min}, ${cents}, ${deposit}) returning id`;
    return s.id as string;
  };
  const cleaning = await service("Limpeza de pele", 60, 12000);
  await service("Peeling", 90, 20000, true);
  await service("Hidratação", 60, 8000);
  for (let wd = 0; wd < 7; wd++) await sql`insert into working_hours (tenant_id, weekday, opens, closes) values (${id}, ${wd}, '09:00', '18:00')`;
  return { id, slug, cleaning, service };
}
type Salon = Awaited<ReturnType<typeof seed>>;

async function book(salon: Salon, clientId: string, startsAt: Date) {
  const [a] = await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, price_cents, status)
    values (${salon.id}, ${clientId}, ${salon.cleaning}, ${startsAt}, ${new Date(startsAt.getTime() + 3_600_000)}, 12000, 'confirmed') returning id`;
  return a.id as string;
}

async function client(salon: Salon, name: string) {
  const phone = `+55119${Math.floor(Math.random() * 90_000_000) + 10_000_000}`;
  const [c] = await sql`insert into clients (tenant_id, name, phone_e164) values (${salon.id}, ${name}, ${phone}) returning id`;
  return { id: c.id as string, phone };
}

/** Cliente com horário marcado, no celular lembrado, já na página do salão. */
async function open(page: Page, startsAt: Date, prepare?: (salon: Salon, appointmentId: string, clientId: string) => Promise<unknown>) {
  const salon = await seed();
  const bia = await client(salon, "Bia Souza");
  const appointmentId = await book(salon, bia.id, startsAt);
  const token = randomBytes(32).toString("base64url");
  await sql`insert into public_booking_devices (tenant_id, phone_e164, token_hash, expires_at)
    values (${salon.id}, ${bia.phone}, ${createHash("sha256").update(`ticket:${token}`).digest("hex")}, now() + interval '30 days')`;
  await prepare?.(salon, appointmentId, bia.id);
  await page.context().addCookies([{ name: `bb_s_${salon.slug}`, value: token, domain: "localhost", path: `/s/${salon.slug}` }]);
  await page.goto(`/s/${salon.slug}`);
  await expect(page.getByRole("heading", { name: "Olá, Bia" })).toBeVisible();
  return { salon, appointmentId, card: page.getByRole("region", { name: "Seu início" }) };
}

/** Escolhe dia e horário na folha de remarcar. */
async function choose(page: Page, name: string, offset: number, time: string) {
  const sheet = page.getByRole("dialog", { name, exact: true });
  await sheet.getByRole("button", { name: new RegExp(dayMonth(dayStr(offset))) }).click();
  await sheet.getByRole("button", { name: time, exact: true }).click();
  return sheet;
}

/** Daqui a 5 h, em hora cheia ou meia: dentro do prazo de 24 h. */
const soon = () => new Date(Math.ceil((Date.now() + 5 * 3_600_000) / 1_800_000) * 1_800_000);

test.describe("link público: ações no horário", () => {
  test("remarca na hora e o cartão mostra a data nova", async ({ page }) => {
    const { appointmentId, card } = await open(page, at(3, "10:00"));
    await card.getByRole("button", { name: "Remarcar", exact: true }).click();
    const sheet = await choose(page, "Remarcar", 4, "10:30");
    await expect(sheet.getByText(short(3, "10:00"), { exact: true })).toBeVisible();
    await expect(sheet.getByText(short(4, "10:30"), { exact: true })).toBeVisible();
    await sheet.getByRole("button", { name: `Remarcar para ${short(4, "10:30")}` }).click();
    await expect(page.getByRole("status").getByText("Pronto, seu horário foi remarcado.")).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "remarcado" })).toBeFocused();
    await expect(card.getByText(cardWhen(4, "10:30"))).toBeVisible();
    const [a] = await sql`select status, starts_at from appointments where id = ${appointmentId}`;
    expect(a.status).toBe("confirmed");
    expect(a.starts_at).toEqual(at(4, "10:30"));
  });

  test("perto do horário: avisa do sinal pago ao cancelar e a remarcação vira pedido", async ({ page }) => {
    const { card } = await open(page, soon(), async (salon, appointmentId, clientId) => {
      await sql`insert into client_ledger (tenant_id, client_id, appointment_id, kind, amount_cents, method)
        values (${salon.id}, ${clientId}, ${appointmentId}, 'payment', 2700, 'pix')`;
    });
    await card.getByRole("button", { name: "Pedir cancelamento" }).click();
    const cancel = page.getByRole("dialog", { name: "Pedir para cancelar?" });
    await expect(cancel.getByText(/Você já pagou R\$\s27,00\. Pela regra do salão, esse valor pode não ser devolvido\./)).toBeVisible();
    await cancel.getByRole("button", { name: "Voltar" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(card.getByRole("button", { name: "Pedir cancelamento" })).toBeFocused();

    await card.getByRole("button", { name: "Remarcar", exact: true }).click();
    const sheet = await choose(page, "Pedir para remarcar", 2, "11:00");
    await sheet.getByRole("button", { name: "Pedir para remarcar" }).click();
    await expect(
      page.getByRole("status").getByText("Pedido enviado. Seu horário atual continua reservado até o salão responder."),
    ).toBeVisible();
    await expect(card.getByText(`Você pediu ${short(2, "11:00")}`)).toBeVisible();
  });

  test("troca o serviço; o que não cabe fica desabilitado", async ({ page }) => {
    const { card } = await open(page, at(3, "10:00"), async (salon) => {
      await salon.service("Escova e hidratação", 150, 18000);
      const other = await client(salon, "Outra Pessoa");
      await book(salon, other.id, at(3, "11:00"));
    });
    await card.getByRole("button", { name: "Trocar serviço" }).click();
    const sheet = page.getByRole("dialog", { name: "Trocar serviço" });
    await expect(sheet.getByRole("button", { name: /Escova e hidratação.*não cabe neste horário/ })).toBeDisabled();
    await expect(sheet.getByRole("button", { name: "Escolha um serviço" })).toBeDisabled();
    await sheet.getByRole("button", { name: /^Hidratação/ }).click();
    await expect(sheet.getByText(/De R\$\s120,00 para R\$\s80,00/)).toBeVisible();
    await expect(sheet.getByText("Termina às 11:00")).toBeVisible();
    await sheet.getByRole("button", { name: "Trocar para Hidratação" }).click();
    await expect(page.getByRole("status").getByText("Pronto, seu serviço foi trocado.")).toBeVisible();
    await expect(card.getByText(/Hidratação · 60 min · R\$\s80,00/)).toBeVisible();
  });

  test("cancelar: oferece remarcar antes; sem conexão avisa e deixa tentar de novo", async ({ page }) => {
    const { salon, card } = await open(page, at(3, "10:00"));
    await card.getByRole("button", { name: "Pedir cancelamento" }).click();
    const cancel = page.getByRole("dialog", { name: "Pedir para cancelar?" });
    await expect(cancel.getByText(/Você já pagou/)).toHaveCount(0);
    await cancel.getByRole("button", { name: "Remarcar em vez de cancelar" }).click();
    const reschedule = page.getByRole("dialog", { name: "Remarcar", exact: true });
    await expect(reschedule).toBeVisible();
    await reschedule.getByRole("button", { name: "Manter como está" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await card.getByRole("button", { name: "Pedir cancelamento" }).click();
    const actions = (url: URL) => url.pathname === `/s/${salon.slug}`;
    await page.route(actions, (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
    await cancel.getByRole("button", { name: "Pedir cancelamento" }).click();
    await expect(cancel.getByRole("alert")).toHaveText("Sem conexão. Verifique a internet e tente de novo.");
    await page.unroute(actions);
    await cancel.getByRole("button", { name: "Pedir cancelamento" }).click();
    await expect(page.getByRole("status").getByText("Pedido enviado. O salão vai responder no seu WhatsApp.")).toBeVisible();
    await expect(card.getByText("Você pediu para cancelar")).toBeVisible();
    await expect(card.getByRole("button", { name: "Pedir cancelamento" })).toHaveCount(0);
  });

  test("horário mudado pelo salão com a folha aberta: nada muda e o cartão mostra a data real", async ({ page }) => {
    const { appointmentId, card } = await open(page, at(3, "10:00"));
    await card.getByRole("button", { name: "Remarcar", exact: true }).click();
    const sheet = await choose(page, "Remarcar", 4, "10:30");
    await sql`update appointments set starts_at = ${at(5, "15:00")}, ends_at = ${at(5, "16:00")} where id = ${appointmentId}`;
    await sheet.getByRole("button", { name: /^Remarcar para / }).click();
    await expect(page.getByRole("alert").filter({ hasText: "Este horário já passou ou não está mais em aberto." })).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(card.getByText(cardWhen(5, "15:00"))).toBeVisible();
    const [a] = await sql`select starts_at from appointments where id = ${appointmentId}`;
    expect(a.starts_at).toEqual(at(5, "15:00"));
  });

  test("horário escolhido ocupado antes de confirmar: o atual continua valendo e a lista atualiza", async ({ page }) => {
    const { salon, card } = await open(page, at(3, "10:00"));
    await card.getByRole("button", { name: "Remarcar", exact: true }).click();
    const sheet = await choose(page, "Remarcar", 4, "10:30");
    const other = await client(salon, "Outra Pessoa");
    await book(salon, other.id, at(4, "10:30"));
    await sheet.getByRole("button", { name: /^Remarcar para / }).click();
    await expect(sheet.getByRole("alert")).toHaveText(
      `Esse horário acabou de ser ocupado. Seu horário de ${short(3, "10:00")} continua valendo.`,
    );
    await expect(sheet.getByRole("button", { name: "10:30", exact: true })).toHaveCount(0);
    await expect(sheet.getByRole("button", { name: "Escolha um horário" })).toBeDisabled();
  });

  test("prazo que vence com a folha aberta: a tela diz que é pedido, não que remarcou", async ({ page }) => {
    const { salon, card } = await open(page, at(3, "10:00"));
    await card.getByRole("button", { name: "Remarcar", exact: true }).click();
    const sheet = await choose(page, "Remarcar", 4, "10:30");
    await sql`update tenants set cancel_notice_hours = 168 where id = ${salon.id}`;
    await sheet.getByRole("button", { name: /^Remarcar para / }).click();
    await expect(page.getByRole("status").getByText(/^Pedido enviado\./)).toBeVisible();
    await expect(page.getByText("Pronto, seu horário foi remarcado.")).toHaveCount(0);
    await expect(card.getByText(cardWhen(3, "10:00"))).toBeVisible();
  });

  test("depois da mudança o cartão fica travado até chegar o horário novo", async ({ page }) => {
    const { salon, card } = await open(page, at(3, "10:00"));
    await card.getByRole("button", { name: "Remarcar", exact: true }).click();
    const sheet = await choose(page, "Remarcar", 4, "10:30");
    let release = () => {};
    const held = new Promise<void>((resolve) => (release = resolve));
    // segura só a leitura da página atualizada (router.refresh), não a ação do servidor (POST)
    await page.route(
      (url) => url.pathname === `/s/${salon.slug}`,
      async (route) => {
        if (route.request().method() === "GET") await held;
        await route.continue();
      },
    );
    await sheet.getByRole("button", { name: /^Remarcar para / }).click();
    await expect(page.getByRole("status").getByText("Pronto, seu horário foi remarcado.")).toBeVisible();
    await expect(card.getByRole("button", { name: "Remarcar", exact: true })).toBeDisabled();
    release();
    await expect(card.getByText(cardWhen(4, "10:30"))).toBeVisible();
    await expect(card.getByRole("button", { name: "Remarcar", exact: true })).toBeEnabled();
  });

  test("horários que não carregam: sem o botão travado de escolher", async ({ page }) => {
    const { salon, card } = await open(page, at(3, "10:00"));
    await page.route(
      (url) => url.pathname === `/s/${salon.slug}`,
      (route) => (route.request().method() === "POST" ? route.abort() : route.continue()),
    );
    await card.getByRole("button", { name: "Remarcar", exact: true }).click();
    const sheet = page.getByRole("dialog", { name: "Remarcar", exact: true });
    await expect(sheet.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Escolha um horário" })).toHaveCount(0);
  });

  test("visita sem o celular lembrado: sem ações e sem a rua", async ({ page }) => {
    const { slug } = await seed();
    await page.goto(`/s/${slug}`);
    await expect(page.getByRole("heading", { name: "Escolha o serviço" })).toBeVisible();
    await expect(page.getByText("Centro, São José dos Campos")).toBeVisible();
    await expect(page.getByText(/Rua das Flores/)).toHaveCount(0);
    for (const name of ["Remarcar", "Trocar serviço", "Pedir cancelamento"])
      await expect(page.getByRole("button", { name, exact: true })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Como chegar" })).toHaveCount(0);
  });
});
