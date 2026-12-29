import { abrir, ir, botoes, texto, foto, browser, espera, TEL, erros } from "./base.mjs";
const alvo = [["norte","Nora","Reis","Espaço Norte","Cabeleireiro(a) / hair stylist",TEL.norte],["iris","Iris","Luz","Studio Iris","Esteticista (facial e corporal)",TEL.iris],["topo","Theo","Alves","Barbearia Topo","Barbearia / barbeiro",TEL.topo]];
for (const [c, n, s, salao, seg, tel] of alvo) {
  const p = await abrir(c);
  await ir(p, "/primeiro-acesso"); await espera(800);
  const b = (name) => p.getByRole("button", { name }).last();
  await p.getByRole("button", { name: /^Continuar com/ }).click(); await espera(800);
  await p.getByPlaceholder("Ex.: Carla").fill(n); await p.getByPlaceholder("Ex.: Mendes").fill(s);
  await b("Continuar").click(); await espera(1500);
  await foto(p, `${c}-salao`);
  await p.getByPlaceholder("Ex.: Studio Carla").fill(salao);
  await p.getByPlaceholder("(11) 98765-4321").fill(tel.slice(2));
  await b("Segmentos").click(); await p.getByText(seg, { exact: true }).last().click();
  await b("Salvar e continuar").click(); await espera(2000);
  await b("Salvar horários").click(); await espera(2000);
  for (let i = 0; i < 12 && p.url().includes("primeiro-acesso"); i++) {
    await p.getByRole("button", { name: /^(Continuar|Pular$|Agora não|Próximo|Começar)/ }).last().click().catch((e) => console.log(c, "parou", i)); await espera(1500);
  }
  console.log(c, p.url(), (await texto(p)).replace(/\n/g, " ").slice(0, 160));
  await p.salvar(); await p.fechar();
}
console.log(erros.slice(0, 5));
await browser.close(); process.exit(0);
