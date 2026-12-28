"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { maskPhone } from "@/lib/phone";
import { QrImage } from "./QrImage";
import { disconnectWhatsapp, renewWhatsappPairing, startWhatsappPairing, whatsappStatus } from "./actions";
import { Icon, TileTitle } from "@/components/ui/Icon";
import { StepGuide } from "@/components/ui/StepGuide";
import { useGlass } from "@/features/glass/useGlass";
import { Pergunta } from "@/components/ui/Pergunta";
import { Switch } from "@/components/ui/Switch";
import { detectPlatform } from "@/features/install/platform";
import { pairingSteps, type PhoneOs } from "./pairing-guide";
import { pairingExpiresAt, pairingTimer, useNow, type PairingPhase } from "./pairing-timer";
import { messageFor } from "@/lib/errors";
import type { GroupBrief } from "@/features/reminders/center";
import { WhatsAppWarning, reviewedThisVisit } from "./WhatsAppWarning";
import { orOffline } from "@/lib/or-offline";

type View = "connected" | "disconnected" | "pairing" | "unavailable";

/** O sistema do aparelho não muda com a página aberta: nada a assinar. No servidor vale iPhone. */
const noSubscribe = () => () => {};
const detectOs = (): PhoneOs =>
  detectPlatform(navigator.userAgent, navigator.maxTouchPoints) === "android" ? "android" : "ios";

const POLL_MS = 3000;
const POLL_MAX = 60; // ~3 minutos por código

/** Anúncio único para o leitor de tela em cada mudança de fase (o número que corre não é lido). */
const PHASE_ANNOUNCE: Partial<Record<PairingPhase, string>> = {
  ending: "Faltam 10 segundos",
  expired: "O código venceu. Toque em Gerar novo código",
};

export function WhatsAppCard({
  initial,
  profilePhone = "",
  messages = [],
}: {
  initial: "open" | "other" | "unavailable";
  /** Telefone comercial do Meu perfil, já com máscara: vem pronto no campo do número (editável). */
  profilePhone?: string;
  /** Central de mensagens resumida por grupo: o aviso antes de conectar mostra o que vai sair. */
  messages?: GroupBrief[];
}) {
  const router = useRouter();
  const [view, setView] = useState<View>(
    initial === "open" ? "connected" : initial === "unavailable" ? "unavailable" : "disconnected",
  );
  const [phone, setPhone] = useState(profilePhone);
  const [code, setCode] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const glass = useGlass();
  /** Primeiro toque em Desconectar só pergunta: os lembretes param de sair. */
  const [confirming, setConfirming] = useState(false);
  /** Quando o código na tela deixa de valer (relógio do aparelho, com margem). */
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  /** "Gerar novo código" falhou: o código anterior já não vale (a instância pode ter saído). */
  const [renewFailed, setRenewFailed] = useState(false);
  const [renewing, startRenew] = useTransition();
  /** Interruptor ligado antes de conectar: mostra o campo do número e o botão que gera o código. */
  const [wantsOn, setWantsOn] = useState(false);
  /** Aviso antes de conectar: as mensagens já saem assim que o WhatsApp conectar. */
  const [warning, setWarning] = useState(false);
  /** Sistema do celular do WhatsApp: vem do aparelho em uso, mas dá para trocar (o WhatsApp do estúdio pode estar em outro). */
  const [picked, setOs] = useState<PhoneOs | null>(null);
  const detected = useSyncExternalStore(noSubscribe, detectOs, () => "ios" as const);
  const os = picked ?? detected;
  const now = useNow(view === "pairing" && expiresAt !== null);
  const timer = expiresAt === null ? null : pairingTimer(expiresAt, now);
  const phase: PairingPhase | null = renewFailed ? "expired" : (timer?.phase ?? null);
  const dead = phase === "expired";
  // A região de anúncio só muda de texto quando muda a fase: o leitor ouve uma vez, nunca o segundo a segundo.
  const announce = !renewing && phase ? (PHASE_ANNOUNCE[phase] ?? "") : "";

  // Já conectado ao abrir: confere uma vez em silêncio. whatsappStatus religa o webhook se faltar (número
  // conectado antes de existir o webhook), para as respostas das clientes chegarem ao app.
  useEffect(() => {
    if (initial === "open") void whatsappStatus().catch(() => null);
  }, [initial]);

  // Enquanto mostra o código, acompanha o estado até conectar (por código: um novo recomeça a contagem).
  useEffect(() => {
    if (view !== "pairing" || expiresAt === null) return;
    let tries = 0;
    let alive = true;
    const id = setInterval(async () => {
      tries++;
      const res = await whatsappStatus().catch(() => null);
      if (!alive) return;
      if (res?.ok && res.data.state === "open") {
        setView("connected");
        notify.success("WhatsApp conectado");
        router.refresh();
      } else if (tries >= POLL_MAX) {
        // Muito depois de vencer: para de perguntar; a tela segue em "Código vencido" com o botão de gerar outro
        clearInterval(id);
      }
    }, POLL_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [view, router, expiresAt]);

  function showCode(pairingCode: string, nextQr: string | null) {
    setCode(pairingCode);
    setQr(nextQr);
    setRenewFailed(false);
    setExpiresAt(pairingExpiresAt(Date.now()));
  }

  function generate() {
    start(async () => {
      const res = await orOffline(startWhatsappPairing(phone));
      if (!res.ok) {
        if (res.code === "VALIDATION") notify.error("VALIDATION");
        else notify.error(res.code, generate);
        return;
      }
      if (res.data.connected) {
        setView("connected");
        notify.success("WhatsApp conectado");
        router.refresh();
        return;
      }
      showCode(res.data.pairingCode, res.data.qr);
      setView("pairing");
    });
  }

  function renew() {
    if (renewing) return;
    startRenew(async () => {
      const res = await renewWhatsappPairing(phone, code).catch(() => null);
      if (!res?.ok) {
        setRenewFailed(true);
        notify.error(res?.code ?? "WHATSAPP_UNAVAILABLE", renew);
        return;
      }
      if (res.data.connected) {
        setView("connected");
        notify.success("WhatsApp conectado");
        router.refresh();
        return;
      }
      showCode(res.data.pairingCode, res.data.qr);
      notify.success("Código novo gerado");
    });
  }

  function disconnect() {
    start(async () => {
      const res = await orOffline(disconnectWhatsapp());
      if (!res.ok) {
        notify.error(res.code, disconnect);
        return;
      }
      setConfirming(false);
      setWantsOn(false);
      setView("disconnected");
      notify.success("WhatsApp desconectado");
    });
  }

  const box = "glass rounded-[1.75rem] px-5 py-4";
  const btn = "btn-glass min-h-11 rounded-full px-4 text-sm font-bold disabled:opacity-60";

  if (view === "unavailable")
    return (
      <div className={box}>
        <TileTitle icon="chat" tint="green">
          WhatsApp
        </TileTitle>
        <p className="text-sm font-semibold text-muted">Indisponível no momento. Tente de novo em instantes.</p>
      </div>
    );

  if (view === "connected")
    return confirming && !glass ? (
      <div className={`${box} grid gap-3`} role="alertdialog" aria-label="Desconectar o WhatsApp?">
        <div>
          <p className="font-bold">Desconectar o WhatsApp?</p>
          <p className="text-sm font-semibold text-muted">
            Lembretes e confirmações param de sair até você conectar de novo.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Botao type="button" className={btn} onClick={() => setConfirming(false)} disabled={pending} autoFocus>
            Cancelar
          </Botao>
          <button
            data-ajuda="desconectar-whatsapp"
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
    ) : (
      <>
        <div className={`${box} flex items-center justify-between gap-3`}>
          <div>
            <TileTitle icon="chat" tint="green">
              WhatsApp
            </TileTitle>
            <p className="text-sm font-semibold text-muted">Conectado. Os lembretes saem por aqui.</p>
          </div>
          <Switch checked onChange={() => setConfirming(true)} label="WhatsApp" />
        </div>
        {confirming ? (
          <Pergunta
            titulo="Desconectar o WhatsApp?"
            texto="Lembretes e confirmações param de sair até você conectar de novo."
            acao="Desconectar"
            ocupado={pending}
            ocupadoLabel="Desconectando…"
            onConfirm={disconnect}
            onClose={() => setConfirming(false)}
          />
        ) : null}
      </>
    );

  const copyButton = (
    <Botao
      type="button"
      className={`${btn} flex items-center justify-center gap-1.5 whitespace-nowrap px-3`}
      disabled={dead || renewing}
      onClick={() =>
        navigator.clipboard.writeText(code).then(
          () => notify.success("Código copiado"),
          () => notify.error("CLIPBOARD"),
        )
      }
    >
      <Icon name="copy" size={16} />
      Copiar código
    </Botao>
  );

  if (view === "pairing")
    return (
      <div className={`${box} grid gap-3`}>
        <p className="font-bold">Escaneie o QR code ou digite o código</p>
        {renewing ? (
          <div className="mx-auto size-64 rounded-2xl bg-soft" aria-hidden="true" />
        ) : qr ? (
          <div className="relative mx-auto">
            <div className={dead ? "opacity-20 blur-[1.5px]" : undefined}>
              <QrImage value={qr} />
            </div>
            {dead ? (
              <p className="absolute inset-0 grid place-content-center justify-items-center gap-1.5 text-center text-sm font-bold">
                <Icon name="clock" size={28} />
                QR vencido
              </p>
            ) : null}
          </div>
        ) : null}
        {renewing ? (
          <div className="mx-auto h-9 w-60 rounded-xl bg-soft" aria-hidden="true" />
        ) : (
          <p
            className={`text-center text-3xl font-bold tracking-[0.2em] ${
              dead ? "text-muted line-through decoration-2 opacity-60" : "text-primary-text"
            }`}
            aria-label={`${dead ? "Código vencido" : "Código"} ${code.split("").join(" ")}`}
          >
            {code}
          </p>
        )}
        {renewing ? (
          <div className="grid gap-1.5">
            <p className="flex items-center gap-1.5 text-sm font-bold text-muted">
              <Icon name="clock" size={16} />
              Gerando um código novo…
            </p>
            <div className="h-1.5 rounded-full bg-line" />
          </div>
        ) : timer ? (
          <div role="timer" aria-live="off" className="grid gap-1.5">
            <p
              className={`flex items-center gap-1.5 text-sm font-bold ${
                dead ? "text-muted" : phase === "ending" ? "text-wait" : ""
              }`}
            >
              <Icon name={phase === "ending" ? "alert" : "clock"} size={16} />
              {dead ? (
                "Código vencido"
              ) : (
                <span>
                  {phase === "ending" ? "Vence em " : "Vale por mais "}
                  <span className="tabular-nums">{timer.clock}</span>
                </span>
              )}
            </p>
            <div className="h-1.5 overflow-hidden rounded-full bg-line">
              <div
                className={`h-full rounded-full transition-[width] duration-1000 ease-linear motion-reduce:transition-none ${
                  phase === "ending" ? "bg-wait" : "bg-primary"
                }`}
                style={{ width: `${dead ? 0 : Math.round(timer.progress * 100)}%` }}
              />
            </div>
          </div>
        ) : null}
        {renewFailed && !renewing ? (
          <p
            role="alert"
            className="flex items-start gap-2 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-bold text-fail"
          >
            <Icon name="alert" size={18} />
            <span>{messageFor("WHATSAPP_UNAVAILABLE")}</span>
          </p>
        ) : null}
        {dead && !renewing ? (
          <>
            <Botao
              type="button"
              onClick={renew}
              className="btn-tint flex min-h-12 items-center justify-center gap-2 rounded-full px-4 font-bold"
            >
              <Icon name="refresh" size={20} />
              {renewFailed ? "Tentar de novo" : "Gerar novo código"}
            </Botao>
            {copyButton}
          </>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {copyButton}
            <Botao
              type="button"
              onClick={renew}
              disabled={renewing}
              aria-busy={renewing}
              className={`${btn} flex items-center justify-center gap-1.5 whitespace-nowrap px-3`}
            >
              {renewing ? <span className="spin" aria-hidden="true" /> : <Icon name="refresh" size={16} />}
              {renewing ? "Gerando código…" : "Gerar novo código"}
            </Botao>
          </div>
        )}
        <p className="sr-only" aria-live="polite" role="status">
          {announce}
        </p>
        <div
          className="grid grid-cols-2 gap-1 rounded-full bg-soft p-1"
          role="radiogroup"
          aria-label="Celular do WhatsApp"
        >
          {(
            [
              ["ios", "iPhone"],
              ["android", "Android"],
            ] as const
          ).map(([value, name]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={os === value}
              onClick={() => setOs(value)}
              className={`min-h-10 rounded-full text-sm font-bold transition-colors ${
                os === value ? "bg-primary text-on-primary shadow-sm" : "text-muted"
              }`}
            >
              {name}
            </button>
          ))}
        </div>
        <StepGuide key={os} steps={pairingSteps(code, os)} label="Como conectar o WhatsApp" />
        <p className="text-sm font-semibold text-muted">Aguardando a conexão…</p>
        <Botao type="button" className={btn} onClick={() => setView("disconnected")}>
          Cancelar
        </Botao>
      </div>
    );

  const open = wantsOn;
  return (
    <div className={`${box} grid gap-3`}>
      <div className="flex items-center justify-between gap-3">
        <div>
          <TileTitle icon="chat" tint="green">
            WhatsApp
          </TileTitle>
          <p className="text-sm font-semibold text-muted">
            {open ? "Digite o número do estabelecimento para gerar o código." : "Ligue para enviar lembretes aos clientes."}
          </p>
        </div>
        <Switch
          checked={open || warning}
          onChange={(on) => {
            if (on && !reviewedThisVisit()) setWarning(true);
            else setWantsOn(on);
          }}
          label="WhatsApp"
        />
      </div>
      <WhatsAppWarning
        open={warning}
        groups={messages}
        onClose={() => setWarning(false)}
        onContinue={() => {
          setWarning(false);
          setWantsOn(true);
        }}
      />
      {open ? (
        <>
          <input
            inputMode="tel"
            autoComplete="off"
            placeholder="(11) 98765-4321"
            aria-label="Número do WhatsApp do estabelecimento"
            value={phone}
            onChange={(e) => setPhone(maskPhone(e.target.value))}
            className="min-h-13 w-full rounded-full border px-5 text-base font-semibold"
          />
          {profilePhone && phone === profilePhone ? (
            <p className="-mt-1 px-2 text-sm font-semibold text-muted">
              Número do seu perfil. Se o WhatsApp do estabelecimento for outro, é só trocar.
            </p>
          ) : null}
          <Botao
            type="button"
            onClick={generate}
            disabled={pending || phone.replace(/\D/g, "").length < 10}
            aria-busy={pending}
            className="btn-tint min-h-12 rounded-full px-4 font-bold disabled:opacity-60"
          >
            {pending ? "Gerando código…" : "Gerar código de conexão"}
          </Botao>
        </>
      ) : null}
    </div>
  );
}
