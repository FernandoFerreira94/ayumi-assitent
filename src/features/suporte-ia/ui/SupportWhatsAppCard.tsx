"use client";

import { useEffect, useState, useTransition } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { Pergunta } from "@/components/ui/Pergunta";
import { Botao } from "@/components/ui/Botao";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { Switch } from "@/components/ui/Switch";
import { AdminBlock, AdminBlockBody, adminRow, adminRows } from "@/features/admin/ui/AdminBlock";
import { setTicketAgentAction } from "@/features/chamados/admin-actions";
import { QrImage } from "@/features/whatsapp/QrImage";
import { phoneLabel } from "@/lib/phone";
import {
  disconnectSupportWhatsapp,
  pairSupportWhatsapp,
  setSupportAgent,
  supportWhatsappStatus,
} from "../admin-actions";
import type { SupportWa } from "../connection";
import { supportWaLabel } from "../wa-label";
import { orOffline } from "@/lib/or-offline";

export type SupportWaInitial = (SupportWa | { missing: "evolution" }) & { ticketAgentOn: boolean };

const POLL_MS = 5000;
const TONE = { ok: "text-ok", wait: "text-wait", off: "text-muted" } as const;
const MISSING_HELP = {
  evolution: "Defina EVOLUTION_URL e EVOLUTION_API_KEY no servidor para conectar o número.",
} as const;

/** Conecta o número de suporte da Bubbly (código + QR), mostra a situação e liga a IA de suporte e o agente. */
export function SupportWhatsAppCard({ initial }: { initial: SupportWaInitial }) {
  const [wa, setWa] = useState<SupportWaInitial>(initial);
  const [pairing, setPairing] = useState<{ code: string; qr: string | null } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const glass = useGlass();
  const [pending, start] = useTransition();
  const [ticketAgentOn, setTicketAgentOn] = useState(initial.ticketAgentOn);
  const [savingAgent, startAgent] = useTransition();

  const missing = "missing" in wa ? wa.missing : null;
  const state = "state" in wa ? wa.state : null;
  const label = supportWaLabel(missing ? "missing" : (state ?? "none"));
  const connected = state === "open";

  // Com o código na tela, pergunta a situação até conectar
  useEffect(() => {
    if (!pairing) return;
    let alive = true;
    const id = setInterval(async () => {
      const res = await supportWhatsappStatus().catch(() => null);
      if (!alive || !res?.ok || !("state" in res.data)) return;
      if (res.data.state === "open") {
        setWa(res.data);
        setPairing(null);
        notify.success("WhatsApp do suporte conectado");
      }
    }, POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [pairing]);

  function generate() {
    start(async () => {
      const res = await pairSupportWhatsapp(pairing?.code).catch(() => null);
      if (!res) {
        notify.error("NETWORK", generate);
        return;
      }
      if (!res.ok) {
        notify.error(res.code, generate);
        return;
      }
      if (res.data.connected) {
        const s = await supportWhatsappStatus();
        if (s.ok) setWa(s.data);
        setPairing(null);
        return;
      }
      setPairing({ code: res.data.pairingCode, qr: res.data.qr });
      if ("state" in wa) setWa({ ...wa, state: "connecting" });
    });
  }

  function disconnect() {
    start(async () => {
      const res = await orOffline(disconnectSupportWhatsapp());
      if (!res.ok) {
        notify.error(res.code, disconnect);
        return;
      }
      setConfirming(false);
      if ("state" in wa) setWa({ ...wa, state: "close" });
      notify.success("WhatsApp do suporte desconectado");
    });
  }

  function toggleAgent(on: boolean) {
    start(async () => {
      const res = await orOffline(setSupportAgent(on));
      if (!res.ok) {
        notify.error(res.code);
        return;
      }
      if ("state" in wa) setWa({ ...wa, agentEnabled: on });
      notify.success(on ? "IA de suporte ligada" : "IA de suporte desligada");
    });
  }

  // Muda na hora e volta se não salvar
  function toggleTicketAgent(on: boolean) {
    setTicketAgentOn(on);
    startAgent(async () => {
      const res = await setTicketAgentAction(on).catch(() => null);
      if (!res?.ok) {
        setTicketAgentOn(!on);
        notify.error(res ? res.code : "NETWORK");
        return;
      }
      notify.success(on ? "Agente dos chamados ligado" : "Agente dos chamados desligado");
    });
  }

  const btn = "btn-glass min-h-11 rounded-full px-4 text-sm font-bold disabled:opacity-60";

  return (
    <>
    <AdminBlock id="whatsapp-suporte" title="Conexão do WhatsApp" icon="phone" tint="teal">
      <AdminBlockBody>
        <div className="min-w-0">
          <p className={`flex items-center gap-1.5 text-sm font-bold ${TONE[label.tone]}`}>
            <Icon name={label.tone === "ok" ? "checkCircle" : label.tone === "wait" ? "clock" : "alert"} size={16} />
            {label.text}
          </p>
          {"phone" in wa ? <p className="font-bold">{phoneLabel(wa.phone)}</p> : null}
        </div>

      {missing ? <p className="text-sm font-semibold text-muted">{MISSING_HELP[missing]}</p> : null}

      {pairing ? (
        <div className="grid gap-3">
          <p className="text-sm font-semibold text-muted">
            No WhatsApp do número: Aparelhos conectados &gt; Conectar com número de telefone. Digite o código ou escaneie o QR.
          </p>
          {pairing.qr ? <QrImage value={pairing.qr} /> : null}
          <p
            className="text-center text-3xl font-bold tracking-[0.2em] text-primary-text"
            aria-label={`Código ${pairing.code.split("").join(" ")}`}
          >
            {pairing.code}
          </p>
          <p className="text-center text-sm font-semibold text-muted">Aguardando a conexão…</p>
        </div>
      ) : null}

      {!missing && (!confirming || glass) ? (
        <div className="flex flex-wrap gap-2">
          {!connected ? (
            <Botao type="button" className="btn-tint min-h-11 rounded-full px-4 text-sm font-bold" onClick={generate} disabled={pending} aria-busy={pending}>
              {pending ? "Gerando código…" : pairing ? "Gerar novo código" : "Conectar"}
            </Botao>
          ) : (
            <Botao type="button" className={btn} onClick={() => setConfirming(true)} disabled={pending}>
              Desconectar
            </Botao>
          )}
        </div>
      ) : null}

      {confirming && glass ? (
        <Pergunta
          titulo="Desconectar o WhatsApp do suporte?"
          texto="A IA de suporte para de responder até você conectar de novo."
          acao="Desconectar"
          ocupado={pending}
          ocupadoLabel="Desconectando…"
          onConfirm={disconnect}
          onClose={() => setConfirming(false)}
        />
      ) : null}
      {confirming && !glass ? (
        <div className="grid gap-2" role="alertdialog" aria-label="Desconectar o WhatsApp do suporte?">
          <p className="text-sm font-semibold text-muted">
            A IA de suporte para de responder até você conectar de novo.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Botao type="button" className={btn} onClick={() => setConfirming(false)} disabled={pending} autoFocus>
              Cancelar
            </Botao>
            <button
              type="button"
              className="min-h-11 rounded-full bg-fail px-4 text-sm font-bold text-white disabled:opacity-60"
              onClick={disconnect}
              disabled={pending}
              aria-busy={pending}
            >
              {pending ? "Desconectando…" : "Desconectar"}
            </button>
          </div>
        </div>
      ) : null}

      </AdminBlockBody>
    </AdminBlock>

    <AdminBlock id="respostas-automaticas" title="Respostas automáticas" icon="sparkles" tint="lavender">
      <div className={adminRows}>
      {"agentEnabled" in wa ? (
        <div className={`flex items-center justify-between gap-3 ${adminRow}`}>
          <div>
            <p className="font-bold">IA de suporte</p>
            <p className="text-sm font-semibold text-muted">
              {connected || wa.agentEnabled ? "A Bubbly responde as dúvidas neste número." : "Conecte o número para ligar."}
            </p>
          </div>
          <Switch
            checked={wa.agentEnabled}
            onChange={toggleAgent}
            label="IA de suporte"
            disabled={!wa.agentEnabled && !connected}
            busy={pending}
          />
        </div>
      ) : null}

      <div className={`flex items-center justify-between gap-3 ${adminRow}`}>
        <div>
          <p className="font-bold">Agente dos chamados</p>
          <p className="text-sm font-semibold text-muted">
            Investiga os chamados novos e sugere a resposta. Nada sai sem o seu toque.
          </p>
        </div>
        <Switch checked={ticketAgentOn} onChange={toggleTicketAgent} label="Agente dos chamados" busy={savingAgent} />
      </div>
      </div>
    </AdminBlock>
    </>
  );
}
