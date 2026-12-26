"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { IconTile } from "@/components/ui/Icon";
import { useIosStoreApp } from "@/features/install/useNativeShell";
import { formatBRL } from "@/lib/dates";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { restartAccountAction } from "../actions";
import { Spinner } from "./PlanSheetShell";
import { fmtPlanDay } from "./status-line";

/**
 * "Conta encerrada": passados os 90 dias os dados foram apagados; o login continua. "Começar de novo" devolve o
 * estabelecimento vazio (links novos) e leva à entrada. Só fica guardado o que a lei exige.
 */
export function AccountClosed({
  closedAt,
  planName,
  amountCents,
  interval,
  iosStore,
}: {
  /** Quando os dados foram apagados (ISO). */
  closedAt: string | null;
  planName: string;
  amountCents: number;
  interval: "month" | "year";
  /** Palpite do servidor: app da loja no iPhone, sem a linha do plano e do preço. */
  iosStore?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const ios = useIosStoreApp(iosStore);

  async function restart() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await restartAccountAction();
      if (!r.ok) {
        notify.error(r.code, () => void restart());
        setBusy(false);
        return;
      }
      // Segue ocupado até a tela trocar
      router.replace(r.data.redirect);
      router.refresh();
    } catch {
      notify.error("NETWORK", () => void restart());
      setBusy(false);
    }
  }

  const item = (icon: Parameters<typeof IconTile>[0]["name"], tint: Parameters<typeof IconTile>[0]["tint"], title: string, text: string) => (
    <div className="flex min-h-14 items-center gap-3 border-b border-line py-1 last:border-0">
      <IconTile name={icon} tint={tint} />
      <span className="grid">
        <span className="font-bold">{title}</span>
        <span className="text-sm font-semibold text-muted">{text}</span>
      </span>
    </div>
  );

  return (
    <section aria-label="Conta encerrada" className="glass grid gap-4 rounded-[1.4rem] p-4" data-testid="account-closed">
      <div className="grid gap-1">
        <h2 className="text-xl font-bold">Sua conta foi encerrada</h2>
        <p className="text-sm font-semibold text-muted">
          Como avisamos, os dados foram apagados em <strong>{closedAt ? fmtPlanDay(closedAt) : "-"}</strong>, 90 dias depois do
          cancelamento. Seu login continua funcionando.
        </p>
      </div>

      <div className="grid gap-1">
        <h3 className="px-1 text-xs font-bold uppercase tracking-wide text-muted">Se quiser voltar</h3>
        <div className="rounded-2xl bg-soft px-3">
          {ios
            ? null
            : item("sparkles", "lavender", `Bubbly ${planName}`, `${formatBRL(amountCents)} por ${interval === "year" ? "ano" : "mês"}`)}
          {item("refresh", "blue", "Começa do zero", "Agenda, clientes e serviços vazios")}
          {item("link", "teal", "Link de reservas novo", "O antigo não volta a funcionar")}
        </div>
      </div>

      <div className="grid gap-1">
        <h3 className="px-1 text-xs font-bold uppercase tracking-wide text-muted">O que ficou guardado</h3>
        <div className="rounded-2xl bg-soft px-3">
          {item("shield", "gray", "Só o que a lei exige", "Pagamentos e notas fiscais, pelo prazo legal")}
        </div>
      </div>

      <div className="grid gap-2">
        <Botao
          type="button"
          onClick={() => void restart()}
          disabled={busy}
          className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70"
        >
          {busy ? (
            <>
              <Spinner /> Preparando…
            </>
          ) : (
            "Começar de novo"
          )}
        </Botao>
        <Botao como="a"
          href={`mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent("Conta encerrada")}`}
          className="btn-glass flex min-h-13 items-center justify-center rounded-2xl px-5 font-bold"
        >
          Falar com o suporte
        </Botao>
      </div>
    </section>
  );
}
