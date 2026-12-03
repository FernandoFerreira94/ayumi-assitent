import { redirect } from "next/navigation";

/**
 * Ajustes > Pagamentos virou a página Pagamentos (menu, grupo Gestão). O endereço antigo continua valendo:
 * ?aba=pacotes vai para Planos; o resto (e o retorno ?mp=ok|erro do Mercado Pago) abre a aba Configurar.
 */
export default async function PagamentosAntigo({ searchParams }: { searchParams: Promise<{ aba?: string; mp?: string }> }) {
  const { aba, mp } = await searchParams;
  if (aba === "pacotes") redirect("/planos?aba=pacotes");
  redirect(mp === "ok" || mp === "erro" ? `/pagamentos?aba=configurar&mp=${mp}` : "/pagamentos?aba=configurar");
}
