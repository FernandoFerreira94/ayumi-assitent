"use client";

import Link from "next/link";
import { IconTile, TileTitle, type IconName, type Tint } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { Choice } from "../LinkGlass";
import type { OnlineView } from "../online-view";
import { Cartao } from "./sheets";

const CHANGE = "/pagamentos?aba=configurar&de=link";

/** O meio em uso, só para ler: quem troca chave, conta e valor do sinal é Pagamentos. */
function inUseLine({ account, acceptCard, inUse, pixMasked }: OnlineView): { icon: IconName; tint: Tint; name: string; line: string } {
  if (inUse === "mercadopago")
    return { icon: "card", tint: "blue", name: "Mercado Pago", line: account?.status === "active" && !acceptCard ? "Só Pix, confirma sozinho" : "Pix e cartão, confirma sozinho" };
  if (inUse === "pix") return { icon: "pix", tint: "teal", name: "Meu Pix", line: `Chave ${pixMasked}` };
  return { icon: "wallet", tint: "green", name: "Escolher meio", line: "Nenhum em uso" };
}

/** "Como você recebe": o meio em uso (muda em Pagamentos) e o que cobrar de quem agenda. */
export function PayWays({
  view,
  onDeposit,
  onPayFull,
}: {
  view: OnlineView;
  onDeposit: (on: boolean) => void;
  onPayFull: (on: boolean) => void;
}) {
  const { account, inUse, mpEnabled } = view;
  const down = mpEnabled && !!account && account.status !== "active";
  const way = inUseLine(view);
  const line = down ? (inUse === "pix" ? "A conexão do Mercado Pago caiu. Usando o seu Pix." : "A conexão caiu. O link não consegue cobrar.") : way.line;
  return (
    <Cartao label="Como você recebe">
      <TileTitle icon="wallet" tint="green" as="h2">
        Como você recebe
      </TileTitle>
      <Link
        href={CHANGE}
        aria-label={`${inUse ? "Mudar" : "Escolher"} como você recebe: ${way.name}, ${line}`}
        className={`ao-meio ${down ? "is-caiu" : inUse ? "is-uso" : ""}`}
      >
        <span className="ao-meio-corpo">
          <IconTile name={way.icon} tint={way.tint} size="lg" />
          <span className="min-w-0 flex-1">
            <b className="block">{way.name}</b>
            <span className={`block break-words text-sm font-semibold ${down ? "text-fail" : "text-muted"}`}>{line}</span>
          </span>
        </span>
        <span className="shrink-0 text-sm font-bold text-primary-text">{inUse ? "Mudar" : "Escolher"}</span>
      </Link>

      {view.needsOk ? (
        <p className="ao-aviso">Você decide se cobra ao aprovar cada pedido.</p>
      ) : inUse ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3 pt-1">
          <p className="font-bold">Cobrar ao agendar</p>
          <Choice
            label="Cobrar ao agendar"
            value={view.deposit ? "sinal" : "nada"}
            onPick={(v) => (v === "sinal") !== view.deposit && onDeposit(v === "sinal")}
            options={[
              { value: "nada", label: "Nada" },
              { value: "sinal", label: `Sinal de ${view.depositPct}%` },
            ]}
          />
          <div className="flex items-center justify-between gap-3">
            <p className="font-bold">Cliente pode pagar tudo</p>
            <Switch checked={view.payFull} onChange={onPayFull} label="Cliente pode pagar tudo" />
          </div>
          {inUse === "pix" && (view.deposit || view.payFull) ? (
            <p className="text-sm font-semibold text-muted">O horário fica guardado por 2 horas à espera do comprovante.</p>
          ) : null}
        </div>
      ) : (
        <p className="text-sm font-semibold text-muted">
          {down ? "Enquanto isso, você pode usar o seu Pix." : "Sem isso, o cliente paga no atendimento."}
        </p>
      )}
    </Cartao>
  );
}
