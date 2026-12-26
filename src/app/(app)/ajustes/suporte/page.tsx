import type { Metadata } from "next";
import { PageShell } from "@/components/ui/PageShell";
import { Botao } from "@/components/ui/Botao";
import { withTenant } from "@/db/client";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { getTicket, listTickets } from "@/features/chamados/core";
import { TicketList } from "@/features/chamados/ui/TicketList";
import { getSupportPhone } from "@/features/support/contact";
import { supportWhatsappUrl } from "@/features/support/contact-rules";
import { FaqList } from "@/features/support/ui/FaqList";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Ajuda e suporte" };

/** `?texto=` vem da busca ("Pedir ao suporte"): começa a mensagem para a pessoa só completar. Só texto simples, até 200 caracteres. */
function searchedText(raw: string | string[] | undefined): string {
  const t = (Array.isArray(raw) ? raw[0] : raw)?.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 200);
  return t ? `Procurei por "${t}" no app e não achei. ` : "";
}

/** `?chamado=1042` abre a folha do chamado; valor fora disso é ignorado. */
function ticketParam(raw: string | string[] | undefined): number | null {
  return typeof raw === "string" && /^\d{1,12}$/.test(raw) ? Number(raw) : null;
}

/** Ajustes > Ajuda e suporte: chamados (a resposta chega aqui e no celular), dúvidas comuns e contatos. */
export default async function SuportePage({
  searchParams,
}: {
  searchParams: Promise<{ texto?: string | string[]; chamado?: string | string[] }>;
}) {
  const { texto, chamado } = await searchParams;
  const { tenantId, userId, role } = await requireTenant();
  const viewer = { userId, role };
  const number = ticketParam(chamado);
  const [{ tickets, open }, supportPhone] = await Promise.all([
    withTenant(tenantId, async (tx) => ({
      tickets: await listTickets(tx, viewer),
      open: number ? await getTicket(tx, viewer, number) : null,
    })),
    getSupportPhone(),
  ]);

  return (
    <PageShell back backDesktop backHref="/ajustes" title="Ajuda e suporte">
      <TicketList tickets={tickets} open={open} initialText={searchedText(texto)} />

      <section aria-labelledby="duvidas" className="mt-7 grid gap-2">
        <h2 id="duvidas" className="px-3 text-xs font-bold uppercase tracking-wide text-muted">
          Dúvidas comuns
        </h2>
        <FaqList />
      </section>

      <section aria-labelledby="contato" className="mt-7 grid gap-2">
        <h2 id="contato" className="px-3 text-xs font-bold uppercase tracking-wide text-muted">
          Outros contatos
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Botao como="a"
            href={supportWhatsappUrl(supportPhone, "Olá! Preciso de ajuda com o Bubbly.")}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-glass flex min-h-12 items-center justify-center gap-2 rounded-2xl px-4 font-bold"
          >
            WhatsApp do suporte
          </Botao>
          <Botao como="a"
            href={`mailto:${SUPPORT_EMAIL}`}
            className="btn-glass flex min-h-12 items-center justify-center gap-2 rounded-2xl px-4 font-bold"
          >
            Mandar e-mail
          </Botao>
        </div>
      </section>
    </PageShell>
  );
}
