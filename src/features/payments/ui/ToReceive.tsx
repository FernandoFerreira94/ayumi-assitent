"use client";

import { Icon } from "@/components/ui/Icon";
import { PaymentSheet } from "@/features/appointments/PaymentSheet";
import type { PaymentItem } from "@/features/finance/payments";
import { formatBRL, formatTime } from "@/lib/dates";

const day = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/** Pagamentos > A receber: quem falta pagar no mês (atendimento em aberto ou só com sinal); tocar abre a folha. */
export function ToReceive({ items }: { items: PaymentItem[] }) {
  return (
    <section aria-label="A receber" className="glass min-w-0 rounded-[1.75rem] px-5 py-3">
      {items.length === 0 ? (
        <p className="py-3 text-center text-sm font-semibold text-muted">Ninguém com pagamento em aberto nesse mês.</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((x) => (
            <li key={x.id}>
              <PaymentSheet
                id={x.id}
                clientName={x.clientName}
                price={formatBRL(x.priceCents)}
                payment={x.payment}
                canNotify={!x.optedOut}
                triggerClassName="flex min-h-14 w-full items-center gap-2 py-2.5 text-left active:bg-soft"
              >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{x.clientName}</span>
                      <span className="block truncate text-xs font-semibold text-muted">
                        {day.format(x.startsAt)} {formatTime(x.startsAt)} · {x.serviceName}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-bold text-wait">
                      {x.payment.paidCents > 0
                        ? `falta ${formatBRL(x.payment.remainingCents)}`
                        : formatBRL(x.payment.remainingCents)}
                    </span>
                    <Icon name="arrowRight" size={16} className="shrink-0 text-muted/60" />
              </PaymentSheet>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
