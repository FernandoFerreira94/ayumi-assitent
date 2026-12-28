"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Aba, Abas } from "@/components/ui/Abas";
import { Dica } from "@/components/ui/Dica";
import { Botao } from "@/components/ui/Botao";
import { BotaoTopo } from "@/components/ui/GrupoTopo";
import { notify } from "@/components/feedback/toast";
import { initials } from "@/components/nav/AppMenu";
import { Icon, IconTile, type Tint } from "@/components/ui/Icon";
import { RecentTab } from "@/features/recent-actions/RecentTab";
import { markAllAvisosRead, markClientAvisoRead } from "./actions";
import { avatarColor, type Aviso, type AvisoTone } from "./core";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { openConversation } from "@/features/messaging/ConversationHost";
import { OfferSheet } from "@/features/waitlist/OfferSheet";
import { OPEN_STAGES } from "@/features/waitlist/answer-rules";
import { refusePublicBookingAction } from "@/features/public-booking/actions";
import { ApproveSheet } from "@/features/public-booking/ApproveSheet";

const READ_KEY = "mimo:avisos-lidos";
/** Quanto arrastar para o lado (px) para o aviso contar como visto. */
const SWIPE_DONE = 90;

/** Quadradinho do aviso, como nos Ajustes: vermelho parou, laranja pede ação, verde deu certo, azul é rotina. */
const TONE_TINT: Record<AvisoTone, Tint> = { danger: "red", warning: "orange", success: "green", info: "blue" };

const TAB_CLASS =
  "flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-full px-3 text-base font-bold text-muted transition-colors aria-selected:bg-primary aria-selected:text-on-primary aria-selected:shadow-sm";
const TABS = [
  { id: "avisos", label: "Avisos" },
  { id: "feito", label: "O que eu fiz" },
] as const;

/** Chave de um aviso. O título entra porque traz a contagem: se mudar, o aviso volta como novo. */
const keyOf = (a: Aviso) => `${a.id}|${a.title}`;

function readSeen(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(READ_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}
function writeSeen(keys: string[]) {
  try {
    localStorage.setItem(READ_KEY, JSON.stringify(keys.slice(-60)));
  } catch {}
}

/**
 * Sino em vidro que abre os avisos num diálogo no meio da tela. Cada aviso é só um aviso: tocar abre o que
 * ele pede, deslizar para o lado marca como visto, e "Marcar todas como lidas" limpa a lista.
 * Aviso de mensagem de cliente é gravado no servidor (some em todos os aparelhos); os outros (WhatsApp,
 * Google, pendências) são estados do app e ficam escondidos neste aparelho até a situação mudar.
 */
export function NotificationsSheet({ avisos }: { avisos: Aviso[] }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  useCloseOnHide(ref);
  const [seen, setSeen] = useState<string[]>([]);
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // Aprovar/Recusar do link em andamento: `<appointmentId>:approve|refuse`
  const [deciding, setDeciding] = useState<string | null>(null);
  // Folha do Aprovar (escolhe sinal, total ou nada): fica fora do diálogo do sino, que a fecha ao abrir
  const [approving, setApproving] = useState<Aviso | null>(null);
  const [approveOpen, setApproveOpen] = useState(false);
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("avisos");
  // "O que eu fiz" entra no primeiro toque e fica montada: o "Refazer" não se perde ao olhar os avisos
  const [recentOpened, setRecentOpened] = useState(false);
  // O painel só entra na página na primeira abertura: fechado, o diálogo não deixa texto escondido no DOM
  const [opened, setOpened] = useState(false);
  // "Oferecer a vaga": a folha abre depois de fechar o diálogo (o diálogo modal ficaria por cima dela)
  const [offeringId, setOfferingId] = useState<string | null>(null);
  const [offerOpen, setOfferOpen] = useState(false);

  // localStorage só existe no navegador: lê depois da hidratação, fora do corpo do efeito
  useEffect(() => {
    void Promise.resolve().then(() => setSeen(readSeen()));
  }, []);

  // O aviso vem sempre do `avisos` atual: depois do router.refresh a folha enxerga a oferta e a fila novas
  const offering = avisos.find((a) => a.id === offeringId) ?? null;
  const shown = avisos.filter((a) => !gone.has(a.id) && !seen.includes(keyOf(a)));
  const count = shown.length;
  const close = () => ref.current?.close();

  async function markRead(a: Aviso) {
    setGone((g) => new Set(g).add(a.id));
    if (a.id.startsWith("message-")) {
      const res = await markClientAvisoRead(a.id.slice("message-".length)).catch(() => null);
      if (!res || !res.ok) {
        setGone((g) => {
          const n = new Set(g);
          n.delete(a.id);
          return n;
        });
        return notify.error(res?.ok === false ? res.code : "NETWORK");
      }
      router.refresh();
    } else {
      const next = [...seen, keyOf(a)];
      setSeen(next);
      writeSeen(next);
    }
  }

  /** "Espera meu ok" do link: Aprovar abre a folha (sem pagamento, sinal ou total); Recusar cancela e libera o horário. */
  async function decide(a: Aviso, kind: "approve" | "refuse") {
    if (deciding || !a.approval) return;
    if (kind === "approve") {
      setApproving(a);
      setApproveOpen(true);
      close();
      return;
    }
    setDeciding(`${a.approval.appointmentId}:refuse`);
    const refused = await refusePublicBookingAction(a.approval.appointmentId).catch(() => null);
    setDeciding(null);
    if (!refused || !refused.ok) return notify.error(refused && !refused.ok ? refused.code : "NETWORK", () => void decide(a, kind));
    setGone((g) => new Set(g).add(a.id));
    notify.success("Agendamento recusado", "O horário voltou a ficar livre.");
    router.refresh();
  }

  function approved(a: Aviso, messaged: boolean) {
    setGone((g) => new Set(g).add(a.id));
    if (messaged) notify.success("Agendamento aprovado", "O cliente recebeu a confirmação.");
    else notify.warning("Agendamento aprovado", "O cliente não recebeu mensagem (sem WhatsApp ou pediu para parar).");
    router.refresh();
  }

  async function markAll() {
    if (busy || count === 0) return;
    setBusy(true);
    const hasMessages = shown.some((a) => a.id.startsWith("message-"));
    const res = hasMessages ? await markAllAvisosRead().catch(() => null) : { ok: true as const };
    setBusy(false);
    if (!res || !res.ok) return notify.error(res && !res.ok ? res.code : "NETWORK", markAll);
    const next = [...seen, ...shown.filter((a) => !a.id.startsWith("message-")).map(keyOf)];
    setSeen(next);
    writeSeen(next);
    setGone((g) => new Set([...g, ...shown.map((a) => a.id)]));
    if (hasMessages) router.refresh();
    notify.success("Tudo marcado como lido");
  }

  return (
    <>
      <Dica text="Notificações">
        <BotaoTopo
          type="button"
          aria-label={count > 0 ? `Notificações, ${count} novas` : "Notificações"}
          aria-haspopup="dialog"
          onClick={() => {
            setOpened(true);
            ref.current?.showModal();
          }}
          className="relative"
        >
          <svg
            viewBox="0 0 24 24"
            className="size-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21h4" />
          </svg>
          {count > 0 ? (
            <span
              aria-hidden="true"
              className="absolute -right-0.5 -top-0.5 grid min-w-5 place-content-center rounded-full bg-primary px-1 text-xs font-bold leading-5 text-on-primary ring-2 ring-white/80"
            >
              {count > 9 ? "9+" : count}
            </span>
          ) : null}
        </BotaoTopo>
      </Dica>
      <dialog
        ref={ref}
        aria-label="Notificações"
        // Toque no fundo: o alvo é o próprio <dialog>, que ocupa a tela toda
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className="notif-dialog"
        // Na próxima abertura o sino começa nos avisos e a lista é buscada de novo
        onClose={() => {
          setTab("avisos");
          setRecentOpened(false);
        }}
      >
        <div className="status-fill" aria-hidden="true" />
        {opened ? (
          <div className="notif-panel grid max-h-[min(78dvh,640px)] w-[min(92vw,400px)] grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-3 rounded-[28px] p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">Notificações</h2>
                {tab === "avisos" ? (
                  <p className="text-sm font-semibold text-muted">
                    {count > 0 ? "Deslize para o lado para marcar como vista." : "Tudo em dia por aqui."}
                  </p>
                ) : null}
              </div>
              <Botao
                type="button"
                onClick={close}
                aria-label="Fechar"
                className="btn-glass grid size-11 shrink-0 place-content-center rounded-full"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="size-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </Botao>
            </div>
            <Abas papel="tablist" label="O que ver" value={tab} antes="flex gap-1 rounded-full bg-soft p-1">
              {TABS.map((t) => (
                <Aba
                  key={t.id}
                  on={tab === t.id}
                  role="tab"
                  aria-selected={tab === t.id}
                  onClick={() => {
                    setTab(t.id);
                    if (t.id === "feito") setRecentOpened(true);
                  }}
                  antes={TAB_CLASS}
                  className="flex-1 whitespace-nowrap px-3 text-base"
                >
                  {t.label}
                </Aba>
              ))}
            </Abas>
            <div className="-mx-1 overflow-y-auto px-1">
              {recentOpened ? (
                <div hidden={tab !== "feito"}>
                  <RecentTab onOpenRow={close} />
                </div>
              ) : null}
              <div hidden={tab !== "avisos"}>
              {count === 0 ? (
                <p className="rounded-2xl bg-white/60 px-4 py-3 text-sm font-semibold text-muted">
                  Nenhum atendimento pendente, WhatsApp e Google Agenda conectados.
                </p>
              ) : (
                <ul className="grid gap-2">
                  {shown.map((a) => (
                    <AvisoRow
                      key={a.id}
                      aviso={a}
                      onOpen={() => {
                        void markRead(a);
                        close();
                      }}
                      onRead={() => void markRead(a)}
                      onOffer={() => {
                        setOfferingId(a.id);
                        setOfferOpen(true);
                        close();
                      }}
                      deciding={deciding?.startsWith(`${a.approval?.appointmentId}:`) ? (deciding.split(":")[1] as "approve" | "refuse") : null}
                      onDecide={(kind) => void decide(a, kind)}
                    />
                  ))}
                </ul>
              )}
              </div>
            </div>
            {tab === "avisos" && count > 0 ? (
              <Botao
                type="button"
                onClick={markAll}
                disabled={busy}
                aria-busy={busy}
                className="btn-tint flex min-h-12 items-center justify-center gap-2 rounded-full px-4 font-bold disabled:opacity-60"
              >
                {busy ? <span className="spin" aria-hidden="true" /> : null}
                {busy ? "Marcando…" : "Marcar todas como lidas"}
              </Botao>
            ) : null}
          </div>
        ) : null}
      </dialog>
      {offering?.waitlist ? (
        <OfferSheet
          key={`${offering.id}|${offering.waitlist.offer?.stage ?? ""}|${offering.waitlist.offer?.at ?? ""}`}
          open={offerOpen}
          onOpenChange={setOfferOpen}
          entries={offering.waitlist.entries}
          date={offering.waitlist.date}
          time={offering.waitlist.time}
          offer={offering.waitlist.offer && OPEN_STAGES.includes(offering.waitlist.offer.stage) ? offering.waitlist.offer : null}
          onSent={() => router.refresh()}
          onOpenWhatsApp={(e) => {
            setOfferOpen(false);
            if (e.clientId) openConversation(e.clientId, e.chatText ?? "");
          }}
        />
      ) : null}
      <ApproveSheet
        appointmentId={approving?.approval?.appointmentId ?? null}
        open={approveOpen}
        onOpenChange={setApproveOpen}
        onApproved={(messaged) => approving && approved(approving, messaged)}
        onRefuse={() => approving && void decide(approving, "refuse")}
      />
    </>
  );
}

/** Aviso que acompanha o dedo para o lado; passou do ponto ao soltar, sai da lista como visto. */
function AvisoRow({
  aviso,
  onOpen,
  onRead,
  onOffer,
  deciding,
  onDecide,
}: {
  aviso: Aviso;
  onOpen: () => void;
  onRead: () => void;
  onOffer: () => void;
  deciding: "approve" | "refuse" | null;
  onDecide: (kind: "approve" | "refuse") => void;
}) {
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; sx: number; sy: number; live: boolean } | null>(null);
  const moved = useRef(false);
  const xRef = useRef(0);

  const move = (v: number) => {
    xRef.current = v;
    setX(v);
  };

  function down(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, live: false };
    moved.current = false;
  }
  function onMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.live) {
      // Só vira gesto quando é claramente horizontal: a lista continua rolando na vertical
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      d.live = true;
      moved.current = true;
      setDragging(true);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    move(dx);
  }
  function end(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.live) return;
    setDragging(false);
    if (Math.abs(xRef.current) > SWIPE_DONE) {
      // Termina de sair para o lado antes de sumir da lista
      move(Math.sign(xRef.current) * 420);
      setTimeout(onRead, 180);
    } else move(0);
  }

  const body = (
    <>
      {aviso.client ? (
        <ClientAvatar client={aviso.client} icon={aviso.icon} tint={TONE_TINT[aviso.tone]} />
      ) : (
        <IconTile name={aviso.icon} tint={TONE_TINT[aviso.tone]} />
      )}
      <span className="min-w-0">
        <span className="block font-bold">{aviso.title}</span>
        <span className="block text-sm font-semibold text-muted">{aviso.hint}</span>
      </span>
    </>
  );

  return (
    <li
      style={{
        transform: `translateX(${x}px)`,
        opacity: Math.max(0.2, 1 - Math.abs(x) / 320),
        transition: dragging ? "none" : "transform 0.3s var(--spring), opacity 0.3s",
        touchAction: "pan-y",
      }}
      onPointerDown={down}
      onPointerMove={onMove}
      onPointerUp={end}
      onPointerCancel={end}
      data-tone={aviso.tone}
      className="aviso-row flex items-center gap-1 rounded-2xl pr-1"
    >
      {aviso.approval ? (
        <div className="min-w-0 flex-1 py-3 pl-3 pr-2">
          <Link
            href={aviso.href}
            draggable={false}
            onClick={(e) => {
              if (moved.current) return e.preventDefault();
              onOpen();
            }}
            className="flex items-start gap-3"
          >
            {body}
          </Link>
          <div className="flex gap-2 pt-3">
            <Botao
              data-ajuda="recusar-pedido"
              type="button"
              onClick={() => onDecide("refuse")}
              disabled={!!deciding}
              aria-busy={deciding === "refuse"}
              className="btn-glass flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold disabled:opacity-60"
            >
              {deciding === "refuse" ? <span className="spin" aria-hidden="true" /> : null}
              {deciding === "refuse" ? "Recusando…" : "Recusar"}
            </Botao>
            <Botao
              type="button"
              onClick={() => onDecide("approve")}
              disabled={!!deciding}
              aria-busy={deciding === "approve"}
              className="btn-tint flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold disabled:opacity-60"
            >
              {deciding === "approve" ? <span className="spin" aria-hidden="true" /> : null}
              {deciding === "approve" ? "Aprovando…" : "Aprovar"}
            </Botao>
          </div>
        </div>
      ) : aviso.waitlist ? (
        <div className="min-w-0 flex-1 py-3 pl-3 pr-2">
          <div className="flex items-start gap-3">{body}</div>
          <div className="flex gap-2 pt-3">
            <Botao
              type="button"
              onClick={() => {
                onOpen();
                const w = aviso.waitlist!;
                openNewAppointment({
                  clientId: w.clientId,
                  date: w.date,
                  time: w.time,
                  serviceIds: w.serviceIds,
                  waitlistEntryId: w.entryId,
                });
              }}
              className="btn-tint min-h-11 flex-1 rounded-full px-4 text-sm font-bold"
            >
              Agendar
            </Botao>
            <button
              type="button"
              onClick={onOffer}
              className="min-h-11 flex-[1.4] rounded-full bg-primary px-4 text-sm font-bold text-on-primary"
            >
              {aviso.waitlist.offer && OPEN_STAGES.includes(aviso.waitlist.offer.stage) ? "Ver oferta" : "Oferecer"}
            </button>
          </div>
        </div>
      ) : (
        <Link
          href={aviso.href}
          draggable={false}
          onClick={(e) => {
            // Arrastou: não é toque
            if (moved.current) return e.preventDefault();
            onOpen();
          }}
          className="flex min-w-0 flex-1 items-start gap-3 py-3 pl-3 pr-2"
        >
          {body}
        </Link>
      )}
      <button
        type="button"
        onClick={onRead}
        aria-label={`Marcar como vista: ${aviso.title}`}
        className="grid size-11 shrink-0 place-content-center rounded-full text-muted"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
      </button>
    </li>
  );
}

/** Iniciais da cliente (nome + sobrenome) na cor fixa dela, com o selo do tipo de aviso no canto. */
function ClientAvatar({ client, icon, tint }: { client: { id: string; name: string }; icon: Aviso["icon"]; tint: Tint }) {
  const c = avatarColor(client.id);
  return (
    <span aria-hidden="true" className="relative grid size-9 shrink-0">
      <span
        className="grid size-9 place-content-center rounded-full text-sm font-bold"
        style={{ background: `var(--svc-${c}-soft)`, color: `var(--svc-${c}-ink)`, boxShadow: `0 0 0 1px var(--svc-${c}) inset` }}
      >
        {initials(client.name)}
      </span>
      <span className={`aviso-badge aviso-badge-${tint} absolute -bottom-1 -right-1 grid size-[18px] place-content-center rounded-full text-white ring-2 ring-white`}>
        <Icon name={icon} size={11} />
      </span>
    </span>
  );
}
