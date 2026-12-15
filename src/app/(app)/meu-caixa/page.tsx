import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { PageShell } from "@/components/ui/PageShell";
import { withTenant } from "@/db/client";
import { myCashToday } from "@/features/finance/my-cash";
import { formatBRL, formatTime, todayStr } from "@/lib/dates";
import { requireTenant } from "@/lib/tenant";

export const metadata: Metadata = { title: "Meu caixa" };

const METHOD_LABEL = { pix: "Pix", dinheiro: "Dinheiro", cartao: "Cartão", outro: "Sem forma" } as const;

/** Só a recepção: o que ela mesma recebeu hoje, para conferir ao fechar o balcão (prancha tela G). */
export default async function MeuCaixaPage() {
  await connection(); // "hoje" depende do relógio
  const me = await requireTenant();
  if (me.role !== "reception") redirect("/agenda");
  const cash = await withTenant(me.tenantId, (tx) => myCashToday(tx, me.userId, todayStr()));
  const cards = (["pix", "dinheiro", "cartao", "outro"] as const).filter((m) => m !== "outro" || cash.byMethod.outro > 0);

  return (
    <PageShell back title="Meu caixa">
      <div className="mx-auto grid w-full max-w-[520px] gap-3">
        <section aria-label="Total de hoje" className="rounded-3xl border border-line bg-surface p-5 text-center">
          <p className="text-4xl font-bold tabular-nums text-ok">{formatBRL(cash.totalCents)}</p>
          <p className="text-sm font-semibold text-muted">Só o que você recebeu hoje</p>
        </section>
        <ul className="grid grid-cols-[repeat(auto-fit,minmax(6rem,1fr))] gap-2">
          {cards.map((m) => (
            <li key={m} className="rounded-2xl border border-line bg-surface px-3 py-2 text-center">
              <span className="block text-xs font-bold uppercase tracking-wide text-muted">{METHOD_LABEL[m]}</span>
              <b className="tabular-nums">{formatBRL(cash.byMethod[m])}</b>
            </li>
          ))}
        </ul>
        {cash.items.length > 0 ? (
          <ul aria-label="Recebimentos de hoje" className="rounded-2xl border border-line bg-surface">
            {cash.items.map((i) => (
              <li key={i.id} className="flex min-h-16 items-center gap-3 border-t border-line px-4 py-3 first:border-t-0">
                <span className="min-w-0 flex-1">
                  <b className="block truncate">
                    {i.clientName} · {i.label}
                  </b>
                  <span className="block truncate text-sm font-semibold text-muted">
                    {formatTime(i.at)} · {METHOD_LABEL[i.method]}
                    {i.professionalName ? ` · atendeu ${i.professionalName.split(" ")[0]}` : ""}
                  </span>
                </span>
                <b className="shrink-0 tabular-nums">{formatBRL(i.amountCents)}</b>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border border-line bg-surface px-4 py-6 text-center text-sm font-semibold text-muted">
            Nada recebido hoje ainda. O pagamento que você marcar aparece aqui.
          </p>
        )}
        <p className="px-2 text-sm font-semibold text-muted">
          A dona vê tudo no Financeiro. Para corrigir um lançamento, peça à dona ou à gerente.
        </p>
      </div>
    </PageShell>
  );
}
