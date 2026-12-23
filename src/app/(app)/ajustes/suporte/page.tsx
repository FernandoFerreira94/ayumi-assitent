import type { Metadata } from "next";
import Link from "next/link";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { getTicket, listTickets } from "@/features/chamados/core";
import { TicketList } from "@/features/chamados/ui/TicketList";
import { getSupportPhone } from "@/features/support/contact";
import { supportWhatsappUrl } from "@/features/support/contact-rules";
import { FAQ } from "@/features/support/ui/faq";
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
        <div className="glass divide-y divide-line overflow-hidden rounded-[1.4rem]">
          {FAQ.map((f) => (
            <details key={f.q} className="group px-4">
              <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 font-bold [&::-webkit-details-marker]:hidden">
                <span className="flex-1">{f.q}</span>
                <svg
                  viewBox="0 0 24 24"
                  className="size-4 shrink-0 text-muted transition-transform group-open:rotate-90"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 5l7 7-7 7" />
                </svg>
              </summary>
              <p className="pb-3 text-sm font-semibold text-muted">
                {f.a}{" "}
                {f.href ? (
                  <Link
                    href={f.href}
                    className="inline-flex min-h-11 items-center font-bold text-primary-text underline"
                  >
                    {f.link}
                  </Link>
                ) : null}
              </p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="contato" className="mt-7 grid gap-2">
        <h2 id="contato" className="px-3 text-xs font-bold uppercase tracking-wide text-muted">
          Outros contatos
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <a
            href={supportWhatsappUrl(supportPhone, "Olá! Preciso de ajuda com o Bubbly.")}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-glass flex min-h-12 items-center justify-center gap-2 rounded-2xl px-4 font-bold"
          >
            WhatsApp do suporte
          </a>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="btn-glass flex min-h-12 items-center justify-center gap-2 rounded-2xl px-4 font-bold"
          >
            Mandar e-mail
          </a>
        </div>
      </section>
    </PageShell>
  );
}
