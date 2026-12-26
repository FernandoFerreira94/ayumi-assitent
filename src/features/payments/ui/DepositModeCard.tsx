"use client";

import { useRouter } from "next/navigation";
import { useGlass } from "@/features/glass/useGlass";
import { Pergunta } from "@/components/ui/Pergunta";
import { Botao } from "@/components/ui/Botao";
import { useEffect, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon, TileTitle } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import type { ActionResult } from "@/lib/errors";
import type { WalletSettings } from "@/features/wallet/core";
import type { MpFlash } from "../urls";
import { MpGuideSheet } from "./MpGuideSheet";
import { WalletSheet } from "./WalletSheet";
import { disconnectMercadoPagoAction, setAcceptCardAction, setDepositModeAction } from "../actions";

type Mode = "pix_key" | "mercadopago";
export type MpAccountView = { status: "active" | "revoked" | string; liveMode: boolean } | null;

const CONNECT = "/api/payments/mercadopago/connect";

/**
 * Ajustes > Pagamentos: como o sinal é cobrado. Pix próprio (a cliente manda o comprovante) ou Mercado Pago
 * (link de pagamento, confirma sozinho). Mercado Pago só pode ser escolhido com a conta conectada e ativa.
 */
export function DepositModeCard({
  mode: initialMode,
  acceptCard: initialCard,
  account,
  mpPaid,
  flash,
  settings,
}: {
  settings: WalletSettings;
  mode: Mode;
  acceptCard: boolean;
  account: MpAccountView;
  /** Já houve sinal pago pelo Mercado Pago (passo "testar" do guia) */
  mpPaid: boolean;
  flash: MpFlash | null;
}) {
  const router = useRouter();
  const [mode, setMode] = useState(initialMode);
  const [card, setCard] = useState(initialCard);
  const [busy, setBusy] = useState<null | "mode" | "card" | "off">(null);
  const [confirming, setConfirming] = useState(false);
  const glass = useGlass();
  const active = account?.status === "active";
  const [pixSheet, setPixSheet] = useState(false);
  const noPixKey = !settings.pixKey?.trim();
  const warnNoPixKey = () => notify.problem("Falta a chave Pix", "Sem ela o cliente não consegue pagar o sinal.");

  // Volta do Mercado Pago (?mp=ok|erro|cancelado): avisa uma vez e limpa a URL
  useEffect(() => {
    if (!flash) return;
    if (flash === "ok") notify.success("Mercado Pago conectado", "O sinal agora vai com link de pagamento.");
    else if (flash === "cancelado")
      notify.problem("Conexão cancelada", "Nada mudou. Toque em Conectar Mercado Pago para tentar de novo.");
    else notify.problem("Não deu para conectar o Mercado Pago", "Nada mudou. Tente de novo em instantes.");
    router.replace("/pagamentos?aba=configurar", { scroll: false });
  }, [flash, router]);

  async function run(kind: "mode" | "card" | "off", call: () => Promise<ActionResult>, onOk: () => void) {
    setBusy(kind);
    const res = await call().catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      notify.error(res ? (res.code === "VALIDATION" ? "UNKNOWN" : res.code) : "NETWORK");
      return false;
    }
    onOk();
    router.refresh();
    return true;
  }

  const disconnect = () =>
    void run("off", disconnectMercadoPagoAction, () => {
      setConfirming(false);
      setMode("pix_key");
      notify.success("Mercado Pago desconectado");
    });

  const choose = (next: Mode) => {
    if (busy) return;
    if (next === mode) {
      if (next === "pix_key" && noPixKey) warnNoPixKey();
      return;
    }
    if (next === "mercadopago" && !active) {
      // Rota de API que redireciona para o Mercado Pago: navegação completa, não do router
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = CONNECT;
      return;
    }
    void run(
      "mode",
      () => setDepositModeAction(next),
      () => {
        setMode(next);
        if (next === "pix_key" && noPixKey) warnNoPixKey();
        else notify.success(next === "mercadopago" ? "Sinal pelo Mercado Pago" : "Sinal pelo Pix próprio");
      },
    );
  };

  return (
    <div className="glass grid gap-4 rounded-[1.75rem] p-5">
      <TileTitle as="h2" icon="coins" tint="blue">
        Como receber o sinal
      </TileTitle>

      <div role="radiogroup" aria-label="Como receber o sinal" className="grid gap-2">
        <Option
          checked={mode === "pix_key"}
          disabled={busy !== null}
          onSelect={() => choose("pix_key")}
          title="Pix próprio (chave)"
          hint="O cliente paga na sua chave e manda o comprovante; o Bubbly confere."
        />
        <Option
          checked={mode === "mercadopago"}
          disabled={busy !== null}
          onSelect={() => choose("mercadopago")}
          title="Mercado Pago"
          hint="O cliente recebe um link para pagar por Pix ou cartão e o horário confirma sozinho. O dinheiro cai direto na sua conta."
        />
      </div>

      {mode === "pix_key" && noPixKey ? (
        <div role="alert" className="grid gap-2 rounded-2xl bg-wait-bg px-4 py-3 text-wait">
          <p className="text-sm font-semibold">
            Você ainda não cadastrou uma chave Pix. Sem ela o cliente não consegue pagar o sinal.
          </p>
          <Botao
            type="button"
            onClick={() => setPixSheet(true)}
            className="btn-glass min-h-11 rounded-full px-4 text-base font-bold"
          >
            Cadastrar chave Pix
          </Botao>
        </div>
      ) : null}
      <WalletSheet
        settings={settings}
        open={pixSheet ? { title: "Chave Pix", parts: ["pix"] } : null}
        onClose={() => setPixSheet(false)}
      />

      <MpGuideSheet facts={{ hasAccount: account !== null, active, testedPaid: mpPaid }} />

      {active ? (
        <div className="grid gap-3 border-t border-line pt-3">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2 text-base font-bold">
              <Icon name="checkCircle" size={18} className="text-ok" />
              Mercado Pago conectado
            </span>
            {account && !account.liveMode ? (
              <span className="rounded-full bg-soft px-2.5 py-1 text-xs font-bold">Modo teste</span>
            ) : null}
          </div>
          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-base font-bold">Aceitar cartão</span>
              <Switch
                checked={card}
                busy={busy === "card"}
                label="Aceitar cartão"
                onChange={(next) =>
                  void run(
                    "card",
                    () => setAcceptCardAction(next),
                    () => setCard(next),
                  )
                }
              />
            </div>
            <p className="text-sm font-semibold text-muted">
              {card ? "Pix ou cartão de crédito/débito, à vista." : "Só Pix na página de pagamento."}
            </p>
          </div>
          {confirming && glass ? (
            <Pergunta
              titulo="Desconectar o Mercado Pago?"
              texto="O sinal volta para o Pix próprio. Links já enviados deixam de funcionar."
              acao="Desconectar"
              ocupado={busy === "off"}
              ocupadoLabel="Desconectando…"
              onConfirm={disconnect}
              onClose={() => setConfirming(false)}
            />
          ) : null}
          {confirming && !glass ? (
            <div
              role="alertdialog"
              aria-label="Desconectar o Mercado Pago?"
              className="grid gap-3 rounded-2xl bg-soft p-4"
            >
              <div>
                <p className="font-bold">Desconectar o Mercado Pago?</p>
                <p className="text-sm font-semibold text-muted">
                  O sinal volta para o Pix próprio. Links já enviados deixam de funcionar.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Botao
                  type="button"
                  className="btn-glass min-h-11 rounded-full px-4 text-sm font-bold disabled:opacity-60"
                  onClick={() => setConfirming(false)}
                  disabled={busy === "off"}
                  autoFocus
                >
                  Cancelar
                </Botao>
                <button
                  type="button"
                  className="min-h-11 rounded-full bg-fail px-4 text-sm font-bold text-white disabled:opacity-60"
                  disabled={busy === "off"}
                  aria-busy={busy === "off"}
                  onClick={disconnect}
                >
                  {busy === "off" ? "Desconectando…" : "Desconectar"}
                </button>
              </div>
            </div>
          ) : (
            <Botao
              type="button"
              className="btn-glass min-h-11 rounded-full px-4 text-sm font-bold"
              onClick={() => setConfirming(true)}
            >
              Desconectar
            </Botao>
          )}
        </div>
      ) : (
        <div className="grid gap-2 border-t border-line pt-3">
          {account?.status === "revoked" ? (
            <p role="alert" className="text-sm font-semibold text-fail">
              O acesso ao Mercado Pago caiu. Conecte de novo para voltar a cobrar por link.
            </p>
          ) : null}
          <Botao
            como="a"
            href={CONNECT}
            className="btn-tint flex min-h-12 items-center justify-center gap-2 rounded-full px-4 font-bold"
          >
            <Icon name="link" size={18} />
            {account ? "Conectar de novo" : "Conectar Mercado Pago"}
          </Botao>
          <p className="text-sm font-semibold text-muted">
            Você entra na sua conta do Mercado Pago e autoriza o Bubbly a gerar as cobranças.
          </p>
        </div>
      )}
    </div>
  );
}

function Option({
  checked,
  disabled,
  onSelect,
  title,
  hint,
}: {
  checked: boolean;
  disabled: boolean;
  onSelect: () => void;
  title: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      disabled={disabled}
      onClick={onSelect}
      className={`flex min-h-14 items-start gap-3 rounded-2xl border-2 px-4 py-3 text-left transition-colors disabled:opacity-60 ${
        checked ? "border-primary bg-soft" : "border-line bg-white"
      }`}
    >
      <span
        aria-hidden
        className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 ${
          checked ? "border-primary bg-primary" : "border-line"
        }`}
      >
        {checked ? <span className="size-2 rounded-full bg-white" /> : null}
      </span>
      <span className="grid gap-0.5">
        <span className="font-bold">{title}</span>
        <span className="text-sm font-semibold text-muted">{hint}</span>
      </span>
    </button>
  );
}
