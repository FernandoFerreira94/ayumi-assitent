import type { Page } from "@playwright/test";
import { addDays, dayRange, todayStr } from "../../src/lib/dates";
import { expect, test } from "./fixtures";

const KEY = "bubbly:agenda-offline";
const HOUR = 3_600_000;

/** Cópia salva em `day` (YYYY-MM-DD), às 18:40, com um atendimento em cada dia. */
function copy(day: string, names: [string, string] = ["Marina", "Juliana"]) {
  const dias = [day, addDays(day, 1)].map((d, n) => {
    const [from, to] = dayRange(d).map((x) => x.getTime());
    const i = from + 9 * HOUR;
    return { de: from, ate: to, itens: [{ i, f: i + 1.5 * HOUR, hora: "9h", fim: "10h30", cliente: names[n], servico: "Manicure", aberto: true }] };
  });
  return JSON.stringify({ owner: "t:u", agenda: { v: 1, visto: "18h40", vistoEm: dias[0].de + 18 * HOUR + 40 * 60_000, dias } });
}

async function open(page: Page, saved: string | null) {
  await page.goto("/offline.html");
  await page.evaluate(([k, v]) => (v === null ? localStorage.removeItem(k!) : localStorage.setItem(k!, v!)), [KEY, saved]);
  await page.reload();
}

test("sem internet o app abre com a agenda de hoje e amanhã", async ({ page, context }) => {
  await page.goto("/agenda");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), KEY)).toContain('"dias"');
  await context.setOffline(true);
  await page.goto("/clientes");
  await expect(page.getByRole("heading", { name: "Sua agenda" })).toBeVisible();
  await expect(page.getByText(/^Cópia salva hoje às \d\d:\d\d$/)).toBeVisible();
  await expect(page.getByText("Sem internet. Dá para consultar, mas não para marcar nem mudar.")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Hoje, / })).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Amanhã, / })).toBeVisible();
  // A conexão voltou: abre a tela pedida, sem tocar em nada
  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "Sua agenda" })).toBeHidden();
  await expect(page).toHaveURL(/\/clientes/);
});

test("mostra hora, cliente, serviço e duração, com nome sempre como texto", async ({ page }) => {
  await open(page, copy(todayStr(), ["<img src=x onerror=alert(1)>", "Juliana"]));
  await expect(page.getByText("Cópia salva hoje às 18:40")).toBeVisible();
  await expect(page.getByRole("listitem").first()).toContainText("09:00");
  await expect(page.getByRole("listitem").first()).toContainText("<img src=x onerror=alert(1)>");
  await expect(page.getByRole("listitem").first()).toContainText("Manicure · 1 h 30 min");
  await expect(page.locator("#days img")).toHaveCount(0);
});

test("cópia de ontem: o amanhã de ontem é o hoje", async ({ page }) => {
  await open(page, copy(addDays(todayStr(), -1)));
  await expect(page.getByText("Cópia salva ontem às 18:40")).toBeVisible();
  await expect(page.getByRole("heading", { level: 2 })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: /^Hoje, / })).toBeVisible();
  await expect(page.getByText("Juliana")).toBeVisible();
  await expect(page.getByText("Marina")).toHaveCount(0);
});

for (const [name, saved] of [
  ["sem cópia", null],
  ["cópia de dois dias atrás", copy(addDays(todayStr(), -2))],
  ["cópia estragada", "{x"],
] as const)
  test(`${name}: só o aviso`, async ({ page }) => {
    await open(page, saved);
    await expect(page.getByRole("heading", { name: "Você está sem internet" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Tentar de novo" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sua agenda" })).toBeHidden();
  });

test("a letra da tela sem internet sai sem login (o service worker pode instalar antes de entrar)", async ({ playwright, baseURL }) => {
  const anon = await playwright.request.newContext({ baseURL });
  for (const file of ["/fonts/quicksand-500.ttf", "/fonts/quicksand-700.ttf", "/offline.html"]) {
    const res = await anon.get(file, { maxRedirects: 0 });
    expect(res.status(), file).toBe(200);
  }
  await anon.dispose();
});

test("sem conta aberta o login apaga a cópia", async ({ page, context }) => {
  await open(page, copy(todayStr()));
  await context.clearCookies();
  await page.goto("/login");
  await expect.poll(() => page.evaluate((k) => localStorage.getItem(k), KEY)).toBeNull();
});
