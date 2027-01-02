import type { Page } from "@playwright/test";
import postgres from "postgres";
import { expect, test } from "./fixtures";

const UID = "e2e-duet-conversa";
const hoje = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
/** O primeiro dia de terça a sexta depois de amanhã: aberto no expediente padrão. */
function diaUtil(): { iso: string; ddmm: string } {
  const d = new Date(`${hoje()}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1);
  while (![2, 3, 4, 5].includes(d.getUTCDay()));
  const iso = d.toISOString().slice(0, 10);
  return { iso, ddmm: `${iso.slice(8)}/${iso.slice(5, 7)}` };
}
const banco = async <T,>(f: (sql: ReturnType<typeof postgres>, tenant: string) => Promise<T>): Promise<T> => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    const [m] = await sql`select tenant_id from memberships where user_id = ${UID}`;
    return await f(sql, m!.tenant_id as string);
  } finally {
    await sql.end();
  }
};
const semear = () =>
  banco(async (sql, T) => {
    const [s] = await sql`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
    const c: Record<string, string> = {};
    for (const n of ["Ana Lima", "Ana Souza", "Bruna Reis"]) c[n] = (await sql`insert into clients (tenant_id,name) values (${T},${n}) returning id`)[0]!.id as string;
    return { T, s: s!.id as string, c };
  });
const ha = (horas: number) => new Date(Date.now() - horas * 3_600_000);
const campo = (p: Page) => p.getByRole("textbox", { name: "Mensagem para a Bubbly" }).filter({ visible: true });
const falar = async (p: Page, t: string) => {
  await campo(p).fill(t);
  await campo(p).press("Enter");
};
const conversa = (p: Page) => p.getByRole("log", { name: "Conversa com a Bubbly" });

test.describe("com a chave", () => {
  test.use({ conta: UID });
  test.describe.configure({ mode: "default" });

  test("escrever em outra tela leva à conversa; agenda, confere e grava no calendário", async ({ page }) => {
    await page.goto("/clientes");
    await semear();
    const { iso, ddmm } = diaUtil();
    await falar(page, `marca a bruna pra corte dia ${ddmm} às 14h`);
    await expect(page).toHaveURL(/\/conversa$/);
    await conversa(page).getByRole("button", { name: "Confirmar" }).click();
    await expect(conversa(page).getByText("Agendado", { exact: true })).toBeVisible();
    const [a] = await banco((sql, T) => sql`select to_char(starts_at at time zone 'America/Sao_Paulo','YYYY-MM-DD HH24:MI') q from appointments where tenant_id = ${T}`);
    expect(a!.q).toBe(`${iso} 14:00`);
    await conversa(page).getByRole("link", { name: "Ver" }).click();
    await expect(page).toHaveURL(new RegExp(`/calendario\\?d=${iso}`));
  });

  test("nome repetido pergunta qual; o assunto continua de uma fala para a outra", async ({ page }) => {
    await page.goto("/conversa");
    await semear();
    const { ddmm } = diaUtil();
    await falar(page, `marca a ana pra corte dia ${ddmm} às 15h`);
    await conversa(page).getByRole("button", { name: /Ana Souza/ }).click();
    await expect(conversa(page).getByRole("button", { name: "Confirmar" })).toBeVisible();
    await falar(page, "quanto entrou hoje?");
    await expect(conversa(page).getByText("Recebido hoje", { exact: true })).toBeVisible();
    await falar(page, "e ontem?");
    await expect(conversa(page).getByText("Recebido ontem", { exact: true })).toBeVisible();
  });

  test("novidade do salão abre com os dados, resolve ali mesmo e volta com Desfazer", async ({ page }) => {
    // Primeira visita: a conta é recriada pela fixture; o atendimento entra antes de a tela buscar
    await banco(async (sql, T) => {
      const [s] = await sql`insert into services (tenant_id,name,duration_min,price_cents) values (${T},'Corte',60,8000) returning id`;
      const [c] = await sql`insert into clients (tenant_id,name) values (${T},'Bruna Reis') returning id`;
      await sql`insert into appointments (tenant_id,client_id,service_id,starts_at,ends_at,blocked_until,price_cents,status)
        values (${T},${c!.id},${s!.id},${ha(5)},${ha(4)},${ha(4)},8000,'reschedule_requested')`;
    });
    await page.goto("/conversa");
    await expect(conversa(page).getByText("Chegou 1 novidade.")).toBeVisible();
    await expect(conversa(page).getByText("Novo", { exact: true })).toBeVisible();
    await conversa(page).getByRole("button", { name: /Fechar o horário de Bruna/ }).click();
    await expect(conversa(page).getByText("Já passou. Foi atendido ou faltou?")).toBeVisible();
    await conversa(page).getByRole("button", { name: "Foi atendido" }).click();
    await expect(conversa(page).getByText("Atendimento concluído")).toBeVisible();
    await conversa(page).getByRole("button", { name: "Desfazer" }).click();
    await expect(conversa(page).getByRole("button", { name: /Fechar o horário de Bruna/ })).toBeVisible();
  });

  test("abrir o app cai na conversa uma vez; link com endereço próprio não é trocado", async ({ page, context }) => {
    await context.addCookies([{ name: "bubbly-duet", value: "1", domain: "localhost", path: "/" }]);
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/conversa$/);
    await page.goto("/agenda");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page).toHaveURL(/\/agenda$/);
    const outra = await context.newPage();
    await outra.goto(`/agenda?d=${hoje()}`);
    await expect(outra).toHaveURL(/\/agenda\?d=/);
  });

  test("no desktop o campo fica na página", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/conversa");
    await falar(page, "o que você faz?");
    await expect(conversa(page).locator(".conv-eu")).toHaveText(/o que você faz/);
    await expect(page.getByRole("link", { name: "Conversa" })).toHaveAttribute("aria-current", "page");
  });
});

test("conta comum é mandada para o Painel", async ({ page }) => {
  await page.goto("/conversa");
  await expect(page).toHaveURL(/\/agenda$/);
});
