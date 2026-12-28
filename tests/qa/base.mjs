// Ajudantes do laboratório: navegador (iPhone ou computador) com sessão guardada por conta, banco e serviços falsos.
import { chromium, devices } from "@playwright/test";
import { mkdirSync, existsSync } from "node:fs";
import postgres from "postgres";

export const APP = "http://localhost:3200";
export const EXT = "http://localhost:4010";
export const OUT = "/tmp/qa-lab/fotos";
export const AUTH = "/tmp/qa-lab/sessoes";
mkdirSync(OUT, { recursive: true });
mkdirSync(AUTH, { recursive: true });
export const sql = postgres("postgres://postgres:postgres@localhost:54331/qa_test", { max: 2, onnotice: () => {} });
export const ext = async (path, body) => (await fetch(EXT + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : undefined)).json();
export const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Telefones fictícios das contas e das clientes. */
export const TEL = { lia: "5511988880001", norte: "5511988880002", iris: "5511988880003", topo: "5511988880004", cliente1: "5511977770001", cliente2: "5511977770002", cliente3: "5511977770003" };
export const SENHA = "Qa!12345678";

export const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const { defaultBrowserType: _d, ...iphone } = devices["iPhone 15"];
export const erros = [];

export async function abrir(conta, { desktop = false } = {}) {
  const state = `${AUTH}/${conta}.json`;
  const ctx = await browser.newContext({
    ...(desktop ? { viewport: { width: 1440, height: 900 } } : { ...iphone, deviceScaleFactor: 1 }),
    locale: "pt-BR", timezoneId: "America/Sao_Paulo",
    storageState: existsSync(state) ? state : undefined,
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on("console", (m) => m.type() === "error" && erros.push({ conta, url: page.url(), erro: m.text().slice(0, 300) }));
  page.on("pageerror", (e) => erros.push({ conta, url: page.url(), erro: String(e).slice(0, 300) }));
  page.salvar = () => ctx.storageState({ path: state });
  page.fechar = () => ctx.close();
  return page;
}
export const ir = async (page, path) => {
  await page.goto(APP + path, { waitUntil: "networkidle" }).catch(() => {});
};
export const foto = (page, nome) => page.screenshot({ path: `${OUT}/${nome}.png` });
/** Texto visível, curto, para ler o estado sem gastar imagem. */
export const texto = async (page, sel = "body") => (await page.locator(sel).last().innerText()).replace(/\n{2,}/g, "\n").slice(0, 1500);
export const botoes = (page) => page.evaluate(() => [...document.querySelectorAll("button,a,[role=button],input,select,textarea,[role=radio],[role=switch]")].filter((e) => e.offsetParent || e.getClientRects().length).map((e) => `${e.tagName[0]}:${(e.getAttribute("aria-label") || e.innerText || e.getAttribute("placeholder") || e.name || e.type || "").trim().replace(/\s+/g, " ").slice(0, 40)}`).join(" | "));
