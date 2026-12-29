import { abrir, ir, foto, texto, espera, sql, ext, TEL } from "./base.mjs";
export async function agendar(p, cliente, dia, hora) {
  await ir(p, "/agenda"); await espera(600);
  await p.getByRole("button", { name: /^(Pular)$/ }).click({ timeout: 800 }).catch(() => {});
  await p.getByRole("button", { name: "Criar" }).last().click(); await p.getByRole("button", { name: "Novo agendamento" }).click(); await espera(800);
  const d = p.getByRole("dialog");
  await d.getByText(cliente, { exact: true }).last().click(); await espera(500);
  await d.locator("button", { hasText: /Manicure|Corte|Limpeza|Barba/ }).first().click(); await espera(800);
  await d.getByRole("button", { name: new RegExp(`^${dia}`) }).or(d.getByRole("radio", { name: new RegExp(`^${dia}`) })).first().click(); await espera(800);
  await d.getByText(hora, { exact: true }).click(); await espera(800);
  await d.getByRole("button", { name: /^(Agendar|Confirmar)/ }).last().click(); await espera(3500);
  return (await texto(p, "[role=dialog]").catch(() => "")).replace(/\n/g, " / ").slice(0, 400);
}
export const msgs = async (tel) => (await ext(`/qa/msgs?phone=${tel}`)).map((m) => `${m.from.slice(-4)}>${m.to.slice(-4)} ${m.text?.replace(/\n/g, " ").slice(0, 170)}`);
export const appts = () => sql`select c.name, a.status, to_char(a.starts_at at time zone 'America/Sao_Paulo','DD HH24:MI') as quando, a.price_cents from appointments a join clients c on c.id=a.client_id order by a.created_at`;
