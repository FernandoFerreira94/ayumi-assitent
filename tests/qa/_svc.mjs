import { abrir, ir, foto, browser, espera, texto } from "./base.mjs";
for (const [c, nome, preco] of [["lia","Manicure","45,00"],["norte","Corte","80,00"],["iris","Limpeza de pele","120,00"],["topo","Barba","35,00"]]) {
  const p = await abrir(c);
  await ir(p, "/servicos"); await espera(800);
  await p.getByRole("button",{name:/^(Pular)$/}).click().catch(()=>{}); 
  await p.getByRole("button",{name:"Criar serviço"}).first().click(); await espera(600);
  await p.getByPlaceholder("Ex.: Escova modelada").fill(nome);
  await p.getByPlaceholder("0,00").fill(preco);
  if (c==="lia") await foto(p,"servico-form");
  await p.getByRole("dialog").getByRole("button",{name:/^Criar serviço/}).click(); await espera(1500);
  console.log(c, (await texto(p)).replace(/\n/g," ").slice(0,200));
  if (c==="lia") await foto(p,"servicos-lista");
  await p.salvar(); await p.fechar();
}
const p = await abrir("lia"); await ir(p,"/agenda"); await espera(1000);
await p.getByRole("button",{name:"Criar"}).last().click(); await espera(1500); await foto(p,"agendar-1");
console.log((await texto(p, "[role=dialog]").catch(()=>"sem dialog")).replace(/\n/g," / ").slice(0,500));
await browser.close(); process.exit(0);
