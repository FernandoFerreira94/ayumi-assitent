"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { Botao, BotaoLink } from "@/components/ui/Botao";
import { SHEET_SCROLL, sheetClass, SidePanelClose, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import { ERROR_MESSAGES, messageFor } from "@/lib/errors";
import type { ReceiverFlash } from "@/features/billing/receiver-urls";
import { startReceiverConnectAction } from "../receiver-actions";
import { AdminBlock, AdminBlockBody } from "./AdminBlock";
import { adminInput } from "./styles";
import { TwoFactorSetup } from "./TwoFactorSetup";

export type ReceiverPanelView = {
  status: "env" | "connected" | "refused";
  displayName: string | null;
  hint: string | null;
  /** Já formatados (fuso do Brasil) no servidor */
  connectedAt: string | null;
  lastPaymentAt: string | null;
  cards: number;
  pix: number;
  /** O servidor tem MP_BILLING_CLIENT_ID e MP_BILLING_CLIENT_SECRET */
  canConnect: boolean;
  /** A conta do dono já tem o app autenticador; sem ele não dá para conectar nem trocar */
  hasAuthenticator: boolean;
};

const chip = "rounded-full px-3 py-0.5 text-xs font-bold";

/** Tela Recebimento: qual conta do Mercado Pago recebe as assinaturas, e como conectar ou trocar. */
export function ReceiverPanel({ view, flash }: { view: ReceiverPanelView; flash: ReceiverFlash | null }) {
  const side = useSheetSide();
  const [codeOpen, setCodeOpen] = useState(false);
  const [lockedOpen, setLockedOpen] = useState(flash === "travada");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const shown = useRef(false);

  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    if (flash === "ok") notify.success("Conta conectada", "As assinaturas passam a cair nela.");
    else if (flash === "erro") notify.problem("Não deu para conectar", "Nada mudou. Tente de novo.");
    else if (flash === "cancelado") notify.problem("Conexão cancelada", "Nada mudou.");
  }, [flash]);

  const connected = view.status !== "env";
  const refused = view.status === "refused";

  function askChange() {
    // Com assinatura no cartão a troca é recusada: mostra o porquê antes de pedir o código
    if (view.status === "connected" && view.cards > 0) setLockedOpen(true);
    else setCodeOpen(true);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const r = await startReceiverConnectAction({ code }).catch(() => null);
      if (r?.ok) {
        window.location.assign(r.data.url);
        return;
      }
      const msg = r ? messageFor(r.code) : ERROR_MESSAGES.NETWORK;
      setError(msg);
    });
  }

  return (
    <div className="grid max-w-xl grid-cols-1 gap-4">
      {refused ? (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-2xl bg-wait-bg px-4 py-3 text-sm font-bold text-wait">
          <span>A conta que recebe os planos precisa ser conectada de novo.</span>
        </div>
      ) : null}

      <AdminBlock
        id="rec-conta"
        title="Conta do Mercado Pago"
        icon="coins"
        tint="teal"
        aside={
          <span className={`${chip} ${!connected ? "bg-soft text-primary-text" : refused ? "bg-wait-bg text-wait" : "bg-ok-bg text-ok"}`}>
            {!connected ? "Pelo servidor" : refused ? "Precisa conectar" : "Conectada"}
          </span>
        }
      >
        <AdminBlockBody>
        {connected ? <p className="font-bold">Recebendo em {view.displayName ?? "conta do Mercado Pago"}</p> : null}

        {!connected ? (
          <>
            <p className="text-sm font-semibold text-muted">
              Hoje o dinheiro dos planos cai na conta configurada no servidor. Conecte pelo login do Mercado Pago para
              escolher e trocar por aqui.
            </p>
          </>
        ) : (
          <>
            {refused ? (
              <p className="text-sm font-semibold text-muted">
                O Mercado Pago recusou o acesso (senha trocada ou autorização removida). Novas assinaturas e o Pix ficam
                parados até conectar de novo. As que já existem continuam cobrando no Mercado Pago. Também avisamos você
                por notificação no celular.
              </p>
            ) : (
              <dl className="grid gap-2 text-sm">
                <Row label="Conta Mercado Pago" value={view.hint ? `…${view.hint}` : "—"} />
                <Row label="Conectada em" value={view.connectedAt ?? "—"} />
                <Row label="Último pagamento recebido" value={view.lastPaymentAt ?? "Ainda não"} />
                <Row label="Acesso renovado" value="Sozinho, a cada 5 meses" />
              </dl>
            )}
          </>
        )}

        {!view.hasAuthenticator && view.canConnect ? (
          <TwoFactorSetup />
        ) : !connected || refused ? (
          <>
            <Botao type="button" disabled={!view.canConnect} onClick={() => setCodeOpen(true)} className="btn-tint min-h-13 w-full rounded-2xl px-4 font-bold disabled:opacity-60">
              {refused ? "Conectar de novo" : "Conectar Mercado Pago"}
            </Botao>
            <p className="text-sm font-semibold text-muted">
              {view.canConnect
                ? "Você entra no site do Mercado Pago e autoriza a Bubbly. Nenhuma senha passa por aqui."
                : "Falta configurar MP_BILLING_CLIENT_ID e MP_BILLING_CLIENT_SECRET no servidor (aplicação Bubbly Assinaturas)."}
            </p>
          </>
        ) : null}
        </AdminBlockBody>
      </AdminBlock>

      {view.status === "connected" && view.hasAuthenticator ? (
        <AdminBlock id="rec-troca" title="Trocar de conta" icon="swap" tint="lavender">
          <AdminBlockBody>
          <p className="text-sm font-semibold text-muted">
            Só dá para trocar quando não houver assinatura ativa no cartão. As do Pix passam a cair na conta nova no
            próximo pagamento.
          </p>
          <Botao type="button" onClick={askChange} className="btn-glass min-h-12 w-full rounded-2xl px-4 font-bold">
            Trocar conta
          </Botao>
          </AdminBlockBody>
        </AdminBlock>
      ) : null}

      <Drawer.Root direction={side} open={codeOpen} onOpenChange={setCodeOpen} repositionInputs={false}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[60] bg-black/30" />
          <Drawer.Content className={sheetClass(side, "fixed inset-x-0 bottom-0 mx-auto max-h-[92dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none", "sheet z-[70] flex flex-col")}>
            <SidePanelClose />
            <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
              <div className="px-5 md:px-0">
                <Drawer.Title className="pr-12 text-xl font-bold">Confirme que é você</Drawer.Title>
                <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
                  Mexer na conta que recebe o dinheiro pede o código do seu app autenticador, mesmo já estando no painel.
                </Drawer.Description>
              </div>
              <div className={`${SHEET_SCROLL} grid content-start gap-3`}>
                <label className="grid gap-1 text-sm font-bold">
                  Código de 6 dígitos
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.replace(/[^\d\s]/g, "").slice(0, 7))}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    aria-invalid={error !== null}
                    className={adminInput}
                    placeholder="000000"
                  />
                </label>
                {error ? (
                  <p role="alert" className="text-sm font-bold text-fail">
                    <Icon name="alert" size={14} className="mr-1 inline align-[-2px]" />
                    {error}
                  </p>
                ) : null}
              </div>
              <div className="px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-3 md:px-0 md:pb-0">
                <Botao type="submit" disabled={pending || code.replace(/\s/g, "").length !== 6} className="btn-tint min-h-13 w-full rounded-2xl px-4 font-bold disabled:opacity-60">
                  {pending ? "Confirmando…" : "Continuar"}
                </Botao>
              </div>
            </form>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>

      <Drawer.Root direction={side} open={lockedOpen} onOpenChange={setLockedOpen} repositionInputs={false}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-[60] bg-black/30" />
          <Drawer.Content className={sheetClass(side, "fixed inset-x-0 bottom-0 mx-auto max-h-[92dvh] max-w-[520px] rounded-t-3xl pt-4 outline-none", "sheet z-[70] flex flex-col")}>
            <SidePanelClose />
            <div className="px-5 md:px-0">
              <Drawer.Title className="pr-12 text-xl font-bold">Ainda não dá para trocar</Drawer.Title>
              <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
                {view.cards} {view.cards === 1 ? "assinatura no cartão está ligada" : "assinaturas no cartão estão ligadas"} a esta conta. O
                Mercado Pago não move assinaturas entre contas: se trocar agora, não conseguimos mais cancelar nem mudar o valor delas.
              </Drawer.Description>
            </div>
            <div className={`${SHEET_SCROLL} grid content-start gap-3`}>
              <dl className="grid gap-2 text-sm">
                <Row label="Assinaturas no cartão" value={String(view.cards)} />
                <Row label="No Pix" value={String(view.pix)} />
              </dl>
              <BotaoLink href="/admin/assinantes" className="btn-glass flex min-h-12 items-center justify-center rounded-2xl px-4 font-bold">
                Ver assinantes
              </BotaoLink>
              <Botao como={Drawer.Close} className="btn-tint min-h-13 w-full rounded-2xl px-4 font-bold">Fechar</Botao>
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-line pt-2 first:border-0 first:pt-0">
      <dt className="font-semibold text-muted">{label}</dt>
      <dd className="font-bold">{value}</dd>
    </div>
  );
}
