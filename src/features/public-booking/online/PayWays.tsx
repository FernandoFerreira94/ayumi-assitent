"use client";

import { TileTitle } from "@/components/ui/Icon";
import { MeioLinha } from "@/features/payments/ui/MeioLinha";
import { Switch } from "@/components/ui/Switch";
import { Choice } from "../LinkGlass";
import type { OnlineView } from "../online-view";
import type { PayWay } from "../pay-rules";
import { Cartao } from "./sheets";

/** "Como você recebe": os dois meios, qual está em uso e o que cobrar de quem agenda. */
export function PayWays({
  view,
  busy,
  onUse,
  onOpen,
  onDeposit,
  onPayFull,
}: {
  view: OnlineView;
  busy: boolean;
  onUse: (way: PayWay) => void;
  onOpen: (folha: "conecta" | "mp" | "pix" | "sinal") => void;
  onDeposit: (on: boolean) => void;
  onPayFull: (on: boolean) => void;
}) {
  const { account, inUse, pixMasked, mpEnabled } = view;
  const active = account?.status === "active";
  const down = mpEnabled && !!account && !active;
  return (
    <Cartao label="Como você recebe">
      <TileTitle icon="wallet" tint="green" as="h2">
        Como você recebe
      </TileTitle>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
        {mpEnabled ? (
          <MeioLinha
            icon="card"
            tint="blue"
            nome="Mercado Pago"
            emUso={inUse === "mercadopago"}
            caiu={down}
            linha={
              down
                ? inUse === "pix"
                  ? "A conexão caiu. Usando o seu Pix."
                  : "A conexão caiu. O link não consegue cobrar."
                : active && !view.acceptCard
                  ? "Só Pix, confirma sozinho"
                  : "Pix e cartão, confirma sozinho"
            }
            acao={down ? "Reconectar" : !active ? "Conectar" : inUse !== "mercadopago" ? "Usar" : null}
            ocupado={busy}
            onAcao={() => (active ? onUse("mercadopago") : onOpen("conecta"))}
            onAbrir={() => onOpen(active ? "mp" : "conecta")}
          />
        ) : null}
        <MeioLinha
          icon="pix"
          tint="teal"
          nome="Meu Pix"
          emUso={inUse === "pix"}
          linha={pixMasked ? `Chave ${pixMasked}` : "Cliente paga na sua chave e manda o comprovante"}
          acao={!pixMasked ? "Cadastrar" : inUse !== "pix" ? "Usar" : null}
          ocupado={busy}
          onAcao={() => (pixMasked ? onUse("pix") : onOpen("pix"))}
          onAbrir={() => onOpen("pix")}
        />
      </div>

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
          {view.deposit ? (
            <button type="button" onClick={() => onOpen("sinal")} className="ao-texto">
              Mudar o valor do sinal
            </button>
          ) : null}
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
