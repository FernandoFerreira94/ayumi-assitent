"use client";

import { Icon, IconTile, TileTitle, type IconName } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { Choice, LinkButton } from "../LinkGlass";
import type { OnlineView } from "../online-view";
import type { PayWay } from "../pay-rules";
import { Cartao } from "./sheets";

function MeioLinha({
  icon,
  tint,
  nome,
  linha,
  emUso,
  caiu,
  acao,
  ocupado,
  onAcao,
  onAbrir,
}: {
  icon: IconName;
  tint: "blue" | "teal";
  nome: string;
  linha: string;
  emUso: boolean;
  caiu?: boolean;
  acao: string | null;
  ocupado: boolean;
  onAcao: () => void;
  onAbrir: () => void;
}) {
  return (
    <div className={`ao-meio ${caiu ? "is-caiu" : emUso ? "is-uso" : ""}`}>
      <button type="button" className="ao-meio-corpo" onClick={onAbrir} aria-label={`${nome}. ${emUso ? "Em uso. " : ""}${linha}`}>
        <IconTile name={icon} tint={tint} size="lg" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <b>{nome}</b>
            {emUso ? (
              <span className="ao-selo">
                <Icon name="check" size={13} />
                Em uso
              </span>
            ) : null}
          </span>
          <span className={`block break-words text-sm font-semibold ${caiu ? "text-fail" : "text-muted"}`}>{linha}</span>
        </span>
      </button>
      {acao ? (
        <LinkButton tone={caiu ? "primary" : "light"} glass="min-h-11 shrink-0 text-sm" onClick={onAcao} disabled={ocupado}>
          {ocupado ? <span className="spin" aria-hidden /> : null}
          <span>{acao}</span>
        </LinkButton>
      ) : (
        <Icon name="chevronRight" size={18} className="shrink-0 text-muted" />
      )}
    </div>
  );
}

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
