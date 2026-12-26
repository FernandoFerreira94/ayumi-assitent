"use client";

import Link from "next/link";
import { Botao } from "@/components/ui/Botao";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import type { TicketDetail, TicketRow } from "../core";
import { STATUS_LABEL, type TicketStatus } from "../rules";
import { OpenTicketSheet } from "./OpenTicketSheet";
import { CHECK_HINT, TicketSheet, WAITING_HINT } from "./TicketSheet";

const PILL: Record<TicketStatus, string> = {
  open: "bg-soft text-primary-text",
  in_progress: "bg-soft text-primary-text",
  waiting: "bg-wait-bg text-wait",
  resolved: "bg-ok-bg text-ok",
};

/** Ajuda e suporte: botão de abrir, "Seus chamados" (some sem itens) e as duas folhas. */
export function TicketList({
  tickets,
  open,
  initialText,
}: {
  tickets: TicketRow[];
  /** Chamado do `?chamado=N` (null = nenhum, ou a pessoa não pode ver). */
  open: TicketDetail | null;
  /** Vem de `?texto=` (busca): a folha nova já abre preenchida. */
  initialText: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [showResolved, setShowResolved] = useState(false);
  const [opening, setOpening] = useState(initialText !== "");
  const [seenText, setSeenText] = useState(initialText);
  // A busca pode mandar outro texto com a tela já aberta
  if (initialText !== seenText) {
    setSeenText(initialText);
    if (initialText) setOpening(true);
  }

  const pending = tickets.filter((t) => t.status !== "resolved");
  const resolved = tickets.filter((t) => t.status === "resolved");
  // Resolvido com novidade fica à vista: é nele que a equipe pergunta se deu certo
  const shown = [...pending, ...resolved.filter((t) => showResolved || t.unread)];
  const clearUrl = () => router.replace(pathname, { scroll: false });

  function closeNew(number?: number) {
    setOpening(false);
    if (number) router.replace(`${pathname}?chamado=${number}`, { scroll: false });
    else if (initialText) clearUrl();
  }

  function openNewFromTicket() {
    setOpening(true);
    clearUrl();
  }

  return (
    <div className="grid gap-3">
      <Botao type="button" onClick={() => setOpening(true)} className="btn-tint min-h-12 rounded-2xl px-4 font-bold">
        Abrir chamado
      </Botao>
      {tickets.length ? (
        <section aria-labelledby="chamados" className="mt-2 grid gap-2">
          <h2 id="chamados" className="px-3 text-xs font-bold uppercase tracking-wide text-muted">
            Seus chamados
          </h2>
          {shown.length ? (
            <ul className="glass divide-y divide-line overflow-hidden rounded-[1.4rem]">
              {shown.map((t) => (
                <li key={t.number}>
                  <Link href={`${pathname}?chamado=${t.number}`} scroll={false} className="grid min-h-16 grid-cols-[minmax(0,1fr)] gap-1 px-4 py-3 active:bg-soft">
                    <span className="flex items-center gap-2">
                      {t.unread ? (
                        <>
                          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-primary" />
                          <span className="sr-only">Novidade: </span>
                        </>
                      ) : null}
                      <span className="min-w-0 flex-1 truncate font-bold">{t.title}</span>
                      <span className="shrink-0 text-xs font-bold text-muted">#{t.number}</span>
                    </span>
                    <span className={`justify-self-start rounded-full px-2.5 py-0.5 text-xs font-bold ${PILL[t.status]}`}>
                      {STATUS_LABEL[t.status]}
                    </span>
                    {t.status === "waiting" ? (
                      <span className="text-sm font-semibold text-muted">{t.checking ? CHECK_HINT : WAITING_HINT}</span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {shown.length < tickets.length ? (
            <Botao type="button" onClick={() => setShowResolved(true)} className="btn-glass min-h-12 rounded-2xl px-4 font-bold">
              Ver resolvidos
            </Botao>
          ) : null}
        </section>
      ) : null}
      <TicketSheet ticket={open} onClose={clearUrl} onOpenNew={openNewFromTicket} />
      <OpenTicketSheet open={opening} initialText={initialText} onClose={closeNew} />
    </div>
  );
}
