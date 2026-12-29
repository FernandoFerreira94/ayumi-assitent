// Abre cada tela em cada papel: destino, "R$" visível, rolagem lateral, alvos pequenos, campos < 16px e erros.
import { abrir, ir, browser, espera, texto, sql, erros, APP, AUTH } from "./base.mjs";
import { createHmac, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
const [t] = await sql`select id from tenants where name='Espaço Norte'`;
const tours = ["financeiro","clientes","recursos","pagamentos","pagamentos-equipe","equipe","gestao"];
for (const [nome, role] of (process.env.CRIAR?[["gerente","admin"]]:[])) {
  const uid = randomUUID(), tok = randomUUID().replace(/-/g,"");
  await sql`insert into "user" (id,name,email,"emailVerified") values (${uid}, ${nome}, ${uid+"@qa.test"}, true)`;
  await sql`insert into session (id,"expiresAt",token,"userId") values (${randomUUID()}, now()+interval '2 day', ${tok}, ${uid})`;
  await sql`insert into memberships (user_id,tenant_id,role,tour_done_at,onboarding_done_at,page_tours_seen) values (${uid},${t.id},${role},now(),now(),${tours})`;
  const sig = createHmac("sha256","qa-secret-qa-secret-qa-secret-qa-secret").update(tok).digest("base64");
  writeFileSync(`${AUTH}/${nome}.json`, JSON.stringify({ cookies:[{name:"better-auth.session_token",value:encodeURIComponent(`${tok}.${sig}`),domain:"localhost",path:"/",expires:-1,httpOnly:false,secure:false,sameSite:"Lax"}], origins:[] }));
}
await sql`update memberships set tour_done_at=coalesce(tour_done_at,now()), page_tours_seen=${tours}`;
const rotas = ["/agenda","/calendario","/agendamentos","/clientes","/servicos","/meus-servicos","/vagas","/financeiro","/pagamentos","/planos","/produtos","/equipe","/gestao","/meus-numeros","/meu-caixa","/pendencias","/recursos","/perfil","/ajustes","/ajustes/mensagens","/ajustes/expediente","/ajustes/calendarios","/ajustes/notificacoes","/ajustes/whatsapp","/ajustes/agendamento","/ajustes/plano","/ajustes/suporte","/ajustes/agenda-automatica","/assinar"];
const desktop = !!process.env.DESK;
const contas = process.argv.slice(2);
const out = [];
for (const conta of contas) {
  const p = await abrir(conta, { desktop });
  for (const r of rotas) {
    const antes = erros.length;
    await ir(p, r); await espera(500);
    const s = p.getByRole("button",{name:/^(Pular|Entendi)$/}); if (await s.count()) { await s.last().click().catch(()=>{}); await espera(400); }
    const m = await p.evaluate(() => {
      const vis = (e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== "hidden" && b.top < innerHeight*3 ? b : null; };
      const peq = []; for (const e of document.querySelectorAll("button,a,[role=switch],[role=tab]")) { const b = vis(e); if (b && (b.width < 32 || b.height < 32)) peq.push(`${(e.getAttribute("aria-label")||e.innerText||"").trim().slice(0,25)} ${Math.round(b.width)}x${Math.round(b.height)}`); }
      const campo = [...document.querySelectorAll("input:not([type=radio]):not([type=checkbox]):not([type=hidden]):not([type=file]),textarea,select")].filter((e)=>vis(e) && parseFloat(getComputedStyle(e).fontSize)<16).length;
      return { lateral: document.documentElement.scrollWidth - innerWidth, peq: [...new Set(peq)].slice(0,5), campo, dinheiro: /R\$\s?\d/.test(document.body.innerText), h: document.body.innerText.slice(0,80).replace(/\n/g," ") };
    });
    await p.screenshot({ path: `/tmp/qa-lab/fotos/v-${conta}${desktop?"-d":""}${r.replace(/\//g,"_")}.png` });
    out.push({ conta, r, foi: p.url().replace(APP,""), ...m, erros: erros.slice(antes).map(e=>e.erro.slice(0,120)) });
  }
  await p.fechar();
}
writeFileSync(`/tmp/qa-lab/varredura-${contas.join("-")}${desktop?"-d":""}.json`, JSON.stringify(out, null, 1));
for (const o of out) console.log(o.conta, o.r, o.foi!==o.r?`→${o.foi}`:"", o.dinheiro?"R$":"", o.lateral>1?`LATERAL ${o.lateral}`:"", o.campo?`campo<16:${o.campo}`:"", o.peq.length?`peq:${o.peq.join(";")}`:"", o.erros.length?`ERRO ${o.erros[0]}`:"");
await browser.close(); await sql.end();
