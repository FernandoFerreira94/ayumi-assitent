import { browser, espera, APP, ext, TEL, foto, texto, botoes } from "./base.mjs";
import { devices } from "@playwright/test";
export async function marcar(slug, servico, hora, tel, nome, rotulo = "link") {
  const ctx = await browser.newContext({ ...devices["iPhone 15"], deviceScaleFactor: 1, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const p = await ctx.newPage(); p.setDefaultTimeout(6000);
  const log = async (n) => { await foto(p, `${rotulo}-${n}`); console.log(`--${n}`, (await texto(p)).replace(/\n/g, " / ").slice(0, 500)); };
  await p.goto(`${APP}/s/${slug}`, { waitUntil: "networkidle" }); await espera(800);
  await p.getByRole("button", { name: new RegExp(servico) }).click(); await espera(1500);
  await p.locator("button", { hasText: hora }).click(); await espera(600);
  const cont = p.getByRole("button", { name: /^(Continuar|Confirmar|Seguir|Escolher)/ }); if (await cont.count()) await cont.last().click(); await espera(1200);
  const fone = p.getByPlaceholder("(11) 98765-4321");
  if (await fone.count()) {
    await fone.fill(tel.slice(2)); await p.getByRole("button", { name: "Enviar código" }).click(); await espera(2500);
    const msg = (await ext(`/qa/msgs?phone=${tel}`)).at(-1);
    console.log("CODIGO MSG:", msg?.text?.replace(/\n/g, " ").slice(0, 200));
    const code = /(\d{6})/.exec(msg.text)[1];
    await p.locator("input:not([readonly])").first().fill(code); await espera(2500);
    await log("apos-codigo"); console.log((await botoes(p)).slice(0, 400));
    const n = p.getByRole("textbox", { name: /nome/i }); if (await n.count()) await n.first().fill(nome);
    const fim = p.getByRole("button", { name: /^(Marcar|Confirmar|Agendar|Pedir|Continuar|Ir para)/ }); if (await fim.count()) { await fim.last().click(); await espera(3500); }
  }
  await log("fim");
  return { ctx, p, log };
}
