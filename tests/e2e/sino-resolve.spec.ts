import { createHmac, randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import postgres from "postgres";
import { expect as baseExpect, PAGE_TOUR_IDS, test as base } from "./fixtures";
import { perfilCompleto } from "./perfil-salao";
import { motorSemDesenho } from "./sem-webgl2";
import { umPorVez } from "./vidro-vez";

const test = base.extend(umPorVez);
const expect = baseExpect.configure({ timeout: 30_000 });

// O sino resolve ali mesmo (abre o card, confirma, desfaz, cancela, edita). Com o vidro (conta de ADMIN_USER_IDS) e sem.
const GLASS_OWNER = "e2e-vidro-sino";
test.describe.configure({ mode: "default" });
test.beforeEach(() => test.slow());

// E2E_SHOTS_DIR: fotos das telas em 390 px
const SHOTS = process.env.E2E_SHOTS_DIR;
if (SHOTS) test.use({ deviceScaleFactor: 2 });

let sql: ReturnType<typeof postgres>;
const tenants: string[] = [];
test.beforeAll(() => {
  sql = postgres(process.env.DATABASE_URL!, { max: 2 });
});
test.afterEach(async () => {
  while (tenants.length) await sql`delete from tenants where id = ${tenants.pop()!}`;
});
test.afterAll(async () => {
  await sql.end();
});

/** Estúdio com um horário de amanhã às 10h que não respondeu, já logado no navegador. */
async function seed(context: BrowserContext, glass: boolean) {
  const user = glass ? GLASS_OWNER : randomUUID();
  const p = perfilCompleto("Maria");
  await sql`insert into "user" (id, name, email, "emailVerified") values (${user}, 'Maria', ${`${user}@e2e.test`}, true) on conflict (id) do nothing`;
  await sql`delete from tenants where id in (select tenant_id from memberships where user_id = ${user})`;
  const [{ id }] = await sql`insert into tenants (name, owner_name, business_phone, segments, plan)
    values ('Studio do Sino', ${p.ownerName}, ${p.businessPhone}, ${p.segments}, 'empresa') returning id`;
  tenants.push(id);
  await sql`insert into memberships (user_id, tenant_id, tour_done_at, onboarding_done_at, page_tours_seen)
    values (${user}, ${id}, now(), now(), ${PAGE_TOUR_IDS})`;
  const [svc] = await sql`insert into services (tenant_id, name, duration_min, price_cents) values (${id}, 'Unha em gel', 40, 5000) returning id`;
  for (let wd = 0; wd < 7; wd++) await sql`insert into working_hours (tenant_id, weekday, opens, closes) values (${id}, ${wd}, '09:00', '18:00')`;
  const [cli] = await sql`insert into clients (tenant_id, name, phone_e164) values (${id}, 'Bia Souza', '+5511987650011') returning id`;
  const day = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() + 86_400_000));
  const starts = new Date(`${day}T10:00:00-03:00`);
  const ends = new Date(starts.getTime() + 40 * 60_000);
  const [appt] = await sql`insert into appointments (tenant_id, client_id, service_id, starts_at, ends_at, blocked_until, price_cents, status, reminder_sent_at, no_reply_at)
    values (${id}, ${cli.id}, ${svc.id}, ${starts}, ${ends}, ${ends}, 5000, 'pending_confirmation', now() - interval '3 hours', now() - interval '1 hour') returning id`;
  const token = randomUUID().replace(/-/g, "");
  await sql`insert into session (id, "expiresAt", token, "userId") values (${randomUUID()}, now() + interval '1 day', ${token}, ${user})`;
  const sig = createHmac("sha256", process.env.BETTER_AUTH_SECRET!).update(token).digest("base64");
  await context.clearCookies();
  await context.addCookies([
    { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${sig}`), domain: "localhost", path: "/" },
  ]);
  return appt.id as string;
}

const statusOf = async (id: string) => (await sql`select status from appointments where id = ${id}`)[0].status as string;

const noSideScroll = async (page: Page) => {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const inside = [...document.querySelectorAll(".notif-panel, .notif-panel *")].filter(
          (el) => getComputedStyle(el).overflowY === "auto" && el.scrollWidth > el.clientWidth,
        );
        return document.documentElement.scrollWidth <= innerWidth && !inside.length;
      }),
    )
    .toBe(true);
};

for (const width of [390, 1280]) {
  for (const glass of [false, true]) {
    test(`sino em ${width} px ${glass ? "com" : "sem"} vidro: abre, confirma, desfaz, cancela, edita`, async ({ page, context }) => {
      if (!SHOTS) await motorSemDesenho(context);
      await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
      await page.addInitScript(() =>
        localStorage.setItem("mimo:install-nudge", new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date())),
      );
      const id = await seed(context, glass);
      const shot = async (name: string) => {
        if (SHOTS && width === 390) {
          await page.waitForTimeout(700);
          await page.screenshot({ path: `${SHOTS}/${glass ? "vidro" : "padrao"}-${name}.png` });
        }
      };
      await page.goto("/agenda");
      const bell = page.getByRole("dialog", { name: "Notificações" });
      await expect(async () => {
        await page.getByRole("button", { name: /^Notificações/ }).click({ timeout: 2000 });
        await expect(bell).toBeVisible({ timeout: 2000 });
      }).toPass();

      const head = bell.getByRole("button", { name: /Bia não respondeu/ });
      await shot("1-fechado");
      await head.click();
      await expect(bell.getByText("Unha em gel")).toBeVisible();
      await expect(bell.getByText("amanhã, 10h às 10h40")).toBeVisible();
      await noSideScroll(page);
      await shot("2-aberto");

      await bell.getByRole("button", { name: "Confirmar horário" }).click();
      await expect(bell.getByText("Horário confirmado")).toBeVisible();
      await expect.poll(() => statusOf(id)).toBe("confirmed");
      await shot("3-resolvido");
      await bell.getByRole("button", { name: "Desfazer" }).click();
      await expect(head).toBeVisible();
      await expect.poll(() => statusOf(id)).toBe("pending_confirmation");

      // Editar: o sino se esconde, a folha abre, e na volta o mesmo card está aberto
      await bell.getByRole("button", { name: "Cancelar", exact: true }).waitFor();
      await bell.getByRole("button", { name: "Marcar como vista" }).waitFor();
      await bell.getByRole("button", { name: "Remarcar", exact: true }).click();
      await expect(bell.getByRole("radiogroup", { name: "Horários livres" })).toBeVisible();
      await noSideScroll(page);
      await shot("4-remarcar");
      await bell.getByRole("button", { name: "Outro dia" }).click();
      const folha = page.getByRole("dialog", { name: /Editar Bia/ });
      await expect(folha).toBeVisible();
      await expect(bell).toBeHidden();
      await page.keyboard.press("Escape");
      await expect(folha).toBeHidden();
      await expect(bell).toBeVisible();
      await bell.getByRole("button", { name: "Voltar" }).click();
      await expect(head).toHaveAttribute("aria-expanded", "true");

      await bell.getByRole("button", { name: "Cancelar", exact: true }).click();
      await shot("5-pergunta");
      const confirmar = bell.getByRole("button", { name: /cancelar horário/i });
      // No vidro o vermelho é de segurar
      if (glass) await confirmar.click({ delay: 1500 });
      else await confirmar.click();
      await expect(bell.getByText("Horário cancelado")).toBeVisible();
      await expect.poll(() => statusOf(id)).toBe("cancelled");

      // O que eu fiz: desfaz sem sair do sino
      await bell.getByRole("tab", { name: "O que eu fiz" }).click();
      const linha = bell.getByRole("listitem").filter({ hasText: "Cancelou" }).first();
      await shot("6-feito-fechado");
      await linha.getByRole("button").first().click();
      await expect(linha.getByText("Você marcou")).toBeVisible();
      await shot("7-feito-aberto");
      await linha.getByRole("button", { name: "Desfazer", exact: true }).click();
      const resumo = linha.getByRole("alertdialog", { name: "Desfazer esta ação?" });
      await expect(resumo).toBeVisible();
      await shot("8-feito-pergunta");
      await page.waitForTimeout(700); // o último botão só vale 500 ms depois de aparecer
      await resumo.getByRole("button", { name: "Desfazer", exact: true }).click();
      await expect.poll(() => statusOf(id)).toBe("pending_confirmation");
      await expect(bell).toBeVisible();
      await noSideScroll(page);
    });
  }
}
