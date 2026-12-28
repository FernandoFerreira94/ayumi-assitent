"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Aba, Abas } from "@/components/ui/Abas";
import { Dica } from "@/components/ui/Dica";
import { Botao } from "@/components/ui/Botao";
import { BotaoTopo } from "@/components/ui/GrupoTopo";
import { notify } from "@/components/feedback/toast";
import { RecentTab } from "@/features/recent-actions/RecentTab";
import { markAllAvisosRead, markClientAvisoRead } from "./actions";
import { AvisoCard, type FolhaDoSino, type Resolvido } from "./AvisoCard";
import type { Aviso } from "./core";
import type { Desfazer } from "./Remarcar";
import { useSinoPausa } from "./useSinoPausa";
import type { ErrorCode } from "@/lib/errors";
import { useCloseOnHide } from "@/lib/use-close-on-hide";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { CONVERSATION_CLOSED, openConversation } from "@/features/messaging/ConversationHost";
import { OfferSheet } from "@/features/waitlist/OfferSheet";
import { OPEN_STAGES } from "@/features/waitlist/answer-rules";
import { refusePublicBookingAction } from "@/features/public-booking/actions";
import { ApproveSheet } from "@/features/public-booking/ApproveSheet";

const READ_KEY = "mimo:avisos-lidos";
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
 * Sino em vidro que abre os avisos num diálogo no meio da tela. Tocar num aviso abre o card ali mesmo, com as
 * informações e as ações; abrir não marca como visto. Resolver, deslizar para o lado, "Marcar como vista" ou
 * "Marcar todas como lidas" é que tiram da lista.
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
  const { pausar, voltar, pausado } = useSinoPausa(ref);
  /** Card aberto (um por vez) */
  const [openId, setOpenId] = useState<Aviso["id"] | null>(null);
  /** Resolvidos nesta abertura: viram linha verde e ficam até fechar o sino */
  const [resolved, setResolved] = useState<ReadonlyMap<Aviso["id"], Resolvido>>(new Map());
  /** Cards que abriram uma folha: ficam na lista mesmo que a recarga não os traga mais */
  const [held, setHeld] = useState<ReadonlyMap<Aviso["id"], { aviso: Aviso; index: number }>>(new Map());
  /** Sobe ao voltar de uma folha, para os cards buscarem o detalhe de novo */
  const [version, setVersion] = useState(0);
  /** Cada abertura do sino começa com os cards zerados */
  const [session, setSession] = useState(0);
  const [refuseError, setRefuseError] = useState<{ id: Aviso["id"]; code: ErrorCode } | null>(null);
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
  const shown = avisos.filter((a) => !gone.has(a.id) && !seen.includes(keyOf(a)) && !resolved.has(a.id));
  const count = shown.length;
  const close = () => ref.current?.close();
  // A lista na tela: os de agora, mais os resolvidos e os que abriram folha, no lugar em que estavam
  const list: Aviso[] = avisos.filter((a) => shown.includes(a) || resolved.has(a.id));
  const stays = [...resolved.values(), ...[...held.values()].filter((h) => !resolved.has(h.aviso.id))];
  for (const { aviso, index } of stays.sort((a, b) => a.index - b.index)) {
    if (!list.some((a) => a.id === aviso.id)) list.splice(index, 0, aviso);
  }

  const back = useCallback(() => {
    voltar();
    setVersion((v) => v + 1);
  }, [voltar]);
  useEffect(() => {
    const onClosed = () => {
      if (pausado.current) back();
    };
    window.addEventListener(CONVERSATION_CLOSED, onClosed);
    return () => window.removeEventListener(CONVERSATION_CLOSED, onClosed);
  }, [back, pausado]);

  /** Esconde o sino para a folha abrir, guardando o card onde a pessoa estava. */
  function pause(a: Aviso) {
    const index = Math.max(0, list.findIndex((x) => x.id === a.id));
    setHeld((h) => new Map(h).set(a.id, { aviso: a, index }));
    pausar();
  }

  function resolve(a: Aviso, texto: string, desfaz?: Desfazer) {
    const index = Math.max(0, list.findIndex((x) => x.id === a.id));
    setResolved((r) => new Map(r).set(a.id, { aviso: a, texto, desfaz, index }));
  }

  function undone(a: Aviso) {
    const index = resolved.get(a.id)?.index ?? 0;
    setHeld((h) => new Map(h).set(a.id, { aviso: a, index }));
    setResolved((r) => {
      const n = new Map(r);
      n.delete(a.id);
      return n;
    });
  }

  /** Fechou de verdade: o resolvido sai da lista (mensagem, no servidor; o resto, neste aparelho). */
  function reset() {
    const done = [...resolved.values()].map((r) => r.aviso);
    const local = done.filter((a) => !a.id.startsWith("message-")).map(keyOf);
    if (local.length) {
      const next = [...seen, ...local];
      setSeen(next);
      writeSeen(next);
    }
    const sent = done.filter((a) => a.id.startsWith("message-"));
    if (sent.length) {
      setGone((g) => new Set([...g, ...sent.map((a) => a.id)]));
      void Promise.all(sent.map((a) => markClientAvisoRead(a.id.slice("message-".length)).catch(() => null))).then(() =>
        router.refresh(),
      );
    }
    setTab("avisos");
    setRecentOpened(false);
    setOpenId(null);
    setResolved(new Map());
    setHeld(new Map());
    setRefuseError(null);
    setSession((s) => s + 1);
  }

  async function markRead(a: Aviso) {
    setGone((g) => new Set(g).add(a.id));
    setHeld((h) => {
      const n = new Map(h);
      n.delete(a.id);
      return n;
    });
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

  /** Recusar pela folha do Aprovar: cancela e libera o horário. */
  async function refuse(a: Aviso) {
    if (!a.approval) return;
    setRefuseError(null);
    const res = await refusePublicBookingAction(a.approval.appointmentId).catch(() => null);
    if (!res || !res.ok) return setRefuseError({ id: a.id, code: res && !res.ok ? res.code : "NETWORK" });
    resolve(a, "Pedido recusado, horário livre");
    router.refresh();
  }

  function approved(a: Aviso, messaged: boolean) {
    resolve(a, messaged ? "Pedido aprovado" : "Pedido aprovado, o cliente não recebeu mensagem");
    router.refresh();
  }

  function folha(a: Aviso, kind: FolhaDoSino) {
    if (kind === "aprovar") {
      setApproving(a);
      setApproveOpen(true);
      pause(a);
    } else if (kind === "oferecer") {
      setOfferingId(a.id);
      setOfferOpen(true);
      pause(a);
    } else if (kind === "whatsapp" && a.client) {
      pause(a);
      openConversation(a.client.id, "");
    } else if (kind === "agendar" && a.waitlist) {
      void markRead(a);
      close();
      const w = a.waitlist;
      openNewAppointment({
        clientId: w.clientId,
        date: w.date,
        time: w.time,
        serviceIds: w.serviceIds,
        waitlistEntryId: w.entryId,
      });
    } else if (kind === "ir") {
      close();
      router.push(a.href);
    }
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
        // Na próxima abertura o sino começa nos avisos e a lista é buscada de novo. Pausado = uma folha por cima
        onClose={() => {
          if (!pausado.current) reset();
        }}
      >
        <div className="status-fill" aria-hidden="true" />
        {opened ? (
          <div className="notif-panel grid max-h-[min(86dvh,740px)] w-[min(92vw,400px)] grid-rows-[auto_auto_minmax(0,1fr)_auto] gap-3 rounded-[28px] p-5">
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
                  <RecentTab versao={version} onFolha={(open) => (open ? pausar() : back())} />
                </div>
              ) : null}
              <div hidden={tab !== "avisos"}>
              {list.length === 0 ? (
                <p className="rounded-2xl bg-white/60 px-4 py-3 text-sm font-semibold text-muted">
                  Nenhum atendimento pendente, WhatsApp e Google Agenda conectados.
                </p>
              ) : (
                <ul className="grid gap-2">
                  {list.map((a) => (
                    <AvisoCard
                      key={`${session}-${a.id}`}
                      aviso={a}
                      open={openId === a.id}
                      resolved={resolved.get(a.id)}
                      versao={version}
                      erro={refuseError?.id === a.id ? refuseError.code : null}
                      onToggle={() => setOpenId((id) => (id === a.id ? null : a.id))}
                      onRead={() => void markRead(a)}
                      onFolha={(kind) => folha(a, kind)}
                      onPausar={(open) => (open ? pause(a) : back())}
                      onResolved={(texto, desfaz) => resolve(a, texto, desfaz)}
                      onUndone={() => undone(a)}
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
          onOpenChange={(next) => {
            setOfferOpen(next);
            if (!next) back();
          }}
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
        onOpenChange={(next) => {
          setApproveOpen(next);
          if (!next) back();
        }}
        onApproved={(messaged) => approving && approved(approving, messaged)}
        onRefuse={() => approving && void refuse(approving)}
      />
    </>
  );
}
