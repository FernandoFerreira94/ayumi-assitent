"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Botao } from "@/components/ui/Botao";
import { Icon, IconTile, type Tint } from "@/components/ui/Icon";
import { Vidro } from "@/components/ui/Vidro";
import { initials } from "@/components/nav/AppMenu";
import { updateStatus } from "@/features/appointments/actions";
import { EditAppointmentSheet } from "@/features/appointments/EditAppointmentSheet";
import { EditDetailsSheet } from "@/features/appointments/EditDetailsSheet";
import { NotifyAsk } from "@/features/appointments/NotifyAsk";
import { warnSync } from "@/features/appointments/sync-warning";
import { useGlass } from "@/features/glass/useGlass";
import { sendAppointmentMessageAction } from "@/features/messaging/actions";
import { confirmIdentity } from "@/features/native/lock";
import { refusePublicBookingAction } from "@/features/public-booking/actions";
import { STATUS_PILL } from "@/features/recent-actions/RecentRow";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";
import { ACAO_LABEL, avisoAcoes, avisoFatos, type AcaoId } from "./acoes";
import { loadAvisoDetail } from "./actions";
import { avatarColor, type Aviso, type AvisoTone } from "./core";
import type { AvisoDetail } from "./detail";
import { isFuture, slotLabel } from "./dia";
import { moveTo, Remarcar, type Desfazer } from "./Remarcar";

/** Quanto arrastar para o lado (px) para o aviso contar como visto. */
const SWIPE_DONE = 90;
/** Quadradinho do aviso, como nos Ajustes: vermelho parou, laranja pede ação, verde deu certo, azul é rotina. */
const TONE_TINT: Record<AvisoTone, Tint> = { danger: "red", warning: "orange", success: "green", info: "blue" };

const ICON: Record<AcaoId, React.ComponentProps<typeof Icon>["name"]> = {
  confirmar: "check",
  pedir: "message",
  aceitar: "check",
  escolher: "reschedule",
  remarcar: "reschedule",
  whatsapp: "chat",
  editar: "pencil",
  cancelar: "close",
  aprovar: "check",
  recusar: "close",
  oferecer: "message",
  agendar: "calendar",
  ir: "chevronRight",
  atendido: "check",
  faltou: "userX",
  desfazer: "undo",
};

export type Resolvido = { aviso: Aviso; texto: string; desfaz?: Desfazer; index: number };

/** O que abre outra tela ou folha: quem cuida é o sino, que se esconde e volta. */
export type FolhaDoSino = "aprovar" | "oferecer" | "agendar" | "ir" | "whatsapp";

type Etapa = "cancelar" | "recusar" | "aceitar" | "remarcar";

const primary = "btn-tint flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-60";

export function AvisoCard({
  aviso,
  open,
  resolved,
  versao,
  erro: externalError,
  onToggle,
  onRead,
  onFolha,
  onPausar,
  onResolved,
  onUndone,
  sugestao,
}: {
  aviso: Aviso;
  open: boolean;
  resolved?: Resolvido;
  /** Sobe quando o sino volta de uma folha: o detalhe é buscado de novo */
  versao: number;
  /** Erro de uma ação feita pelo sino (recusar pela folha do Aprovar) */
  erro?: ErrorCode | null;
  onToggle: () => void;
  onRead: () => void;
  onFolha: (kind: FolhaDoSino) => void;
  /** As folhas de editar e remarcar abriram ou fecharam */
  onPausar: (aberta: boolean) => void;
  onResolved: (texto: string, desfaz?: Desfazer) => void;
  onUndone: () => void;
  /** Na conversa, o que a Bubbly sugere fazer */
  sugestao?: (detail: AvisoDetail | null) => string;
}) {
  const router = useRouter();
  const ref = useRef<HTMLLIElement>(null);
  const [mounted, setMounted] = useState(open);
  const [detail, setDetail] = useState<AvisoDetail | null>(null);
  const [loadError, setLoadError] = useState<ErrorCode | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [etapa, setEtapa] = useState<Etapa | null>(null);
  const [busy, setBusy] = useState<AcaoId | null>(null);
  /** O segundo toque chega antes de a tela desabilitar o botão */
  const lock = useRef(false);
  /** Só a busca mais nova vale */
  const latest = useRef(0);
  const glass = useGlass();
  if (open && !mounted) setMounted(true);

  const clientId = aviso.client?.id;
  const appointmentId = aviso.appointmentId;
  const needsDetail = !!appointmentId || aviso.id.startsWith("message-");

  const load = useCallback(async () => {
    if (!needsDetail) return;
    const call = ++latest.current;
    const res = await orOffline(loadAvisoDetail(appointmentId ? { appointmentId } : { clientId: clientId! }));
    if (call !== latest.current) return;
    if (res.ok) setDetail(res.data);
    setLoadError(res.ok ? null : res.code);
  }, [needsDetail, appointmentId, clientId]);

  useEffect(() => {
    if (mounted) void Promise.resolve().then(load);
  }, [mounted, versao, load]);

  // Fechar o card desfaz a pergunta que estava nele
  if (!open && etapa) setEtapa(null);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }), 320);
    return () => clearTimeout(t);
  }, [open]);

  const acoes = avisoAcoes(aviso, detail);
  const a = detail?.appointment ?? null;

  /** Uma ação por vez; erro fica no card e o detalhe é recarregado. */
  async function run(id: AcaoId, call: () => Promise<ErrorCode | null>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(id);
    setError(null);
    try {
      const code = await call();
      if (code) {
        setError(code);
        await load();
      } else router.refresh();
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }

  function done(texto: string, desfaz?: Desfazer) {
    setEtapa(null);
    onResolved(texto, desfaz);
  }

  const restore = (id: string, status: string): Desfazer => async () => {
    const res = await orOffline(updateStatus(id, status, false));
    return res.ok ? null : res.code;
  };

  const confirmar = () =>
    void run("confirmar", async () => {
      const res = await orOffline(updateStatus(a!.id, "confirmed", false));
      if (!res.ok) return res.code;
      warnSync(res.data.sync);
      done("Horário confirmado", restore(a!.id, a!.status));
      return null;
    });

  const fechar = (id: "atendido" | "faltou") =>
    void run(id, async () => {
      const res = await orOffline(updateStatus(a!.id, id === "atendido" ? "done" : "no_show", false));
      if (!res.ok) return res.code;
      warnSync(res.data.sync);
      done(id === "atendido" ? "Atendimento concluído" : "Marcado como falta", restore(a!.id, a!.status));
      return null;
    });

  const pedir = () =>
    void run("pedir", async () => {
      const res = await orOffline(sendAppointmentMessageAction(a!.id, "confirm"));
      if (!res.ok) return res.code;
      done("Pedido de confirmação enviado");
      return null;
    });

  const cancelar = (tell: boolean) =>
    void run("cancelar", async () => {
      if (!(await confirmIdentity("Cancelar o horário"))) return null;
      const res = await orOffline(updateStatus(a!.id, "cancelled", tell));
      if (!res.ok) return res.code;
      warnSync(res.data.sync);
      // Com o cliente avisado não há Desfazer: a mensagem já vai sair
      done("Horário cancelado", res.data.told ? undefined : restore(a!.id, a!.status));
      return null;
    });

  const recusar = () =>
    void run("recusar", async () => {
      const res = await orOffline(refusePublicBookingAction(aviso.approval!.appointmentId));
      if (!res.ok) return res.code;
      done("Pedido recusado, horário livre");
      return null;
    });

  const aceitar = (tell: boolean) =>
    void run("aceitar", async () => {
      const asked = detail!.asked!;
      const res = await moveTo(a!, asked, tell);
      if (!res.ok) {
        // Horário preso por uma reserva: a folha de remarcar sabe perguntar
        if (res.code === "SLOT_RESERVED") setEtapa("remarcar");
        return res.code;
      }
      done(`Remarcado para ${slotLabel(asked.date, asked.time, new Date())}`, res.desfaz);
      return null;
    });

  async function undo() {
    if (!resolved?.desfaz) return;
    await run("desfazer", async () => {
      const code = await resolved.desfaz!();
      if (!code) {
        onUndone();
        await load();
      }
      return code;
    });
  }

  function act(id: AcaoId) {
    setError(null);
    if (id === "confirmar") return confirmar();
    if (id === "pedir") return pedir();
    if (id === "atendido" || id === "faltou") return fechar(id);
    if (id === "cancelar" || id === "recusar" || id === "aceitar") return setEtapa(id);
    if (id === "remarcar" || id === "escolher") return setEtapa("remarcar");
    if (id === "aprovar" || id === "oferecer" || id === "agendar" || id === "ir" || id === "whatsapp") return onFolha(id);
  }

  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const drag = useRef<{ id: number; sx: number; sy: number; live: boolean } | null>(null);
  const moved = useRef(false);
  const xRef = useRef(0);
  const slide = (v: number) => {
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
    if (!d.live) {
      // Só vira gesto quando é claramente horizontal: a lista continua rolando na vertical
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(e.clientY - d.sy)) return;
      d.live = true;
      moved.current = true;
      setDragging(true);
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    }
    slide(dx);
  }
  function end(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.live) return;
    setDragging(false);
    if (Math.abs(xRef.current) > SWIPE_DONE) {
      // Termina de sair para o lado antes de sumir da lista
      slide(Math.sign(xRef.current) * 420);
      setTimeout(onRead, 180);
    } else slide(0);
  }

  const lead = aviso.client ? (
    <ClientAvatar client={aviso.client} icon={aviso.icon} tint={TONE_TINT[aviso.tone]} />
  ) : (
    <IconTile name={aviso.icon} tint={TONE_TINT[aviso.tone]} />
  );

  if (resolved) {
    return (
      <li ref={ref} className="nt-card is-feito">
        <span className="nt-ico bg-ok-bg text-ok">
          <Icon name="check" size={20} />
        </span>
        <span className="min-w-0 flex-1" role="status">
          <b className="nt-tit">{resolved.texto}</b>
          <span className="nt-dica">{aviso.client?.name ?? aviso.title}</span>
          {error ? (
            <span role="alert" className="block text-sm font-semibold text-fail">
              {messageFor(error)}
            </span>
          ) : null}
        </span>
        {resolved.desfaz ? (
          <button data-ajuda="desfazer-no-sino" type="button" className="nt-pilula" disabled={!!busy} aria-busy={busy === "desfazer"} onClick={() => void undo()}>
            {busy === "desfazer" ? "Desfazendo…" : "Desfazer"}
          </button>
        ) : null}
      </li>
    );
  }

  const shownError = error ?? externalError ?? null;
  const tile = glass ? "" : "btn-glass action-tile flex min-h-16 flex-col items-center justify-center gap-1 rounded-2xl px-1 text-sm font-bold disabled:opacity-60";
  const danger = (id: AcaoId) => id === "cancelar" || id === "recusar";
  const futureWithPhone = !!a && a.hasPhone && isFuture(a.date, a.start);

  const group = acoes.outras.map((id) => {
    if (id === "editar")
      return (
        <EditDetailsSheet
          key={id}
          id={a!.id}
          clientName={a!.clientName}
          date={a!.date}
          start={a!.start}
          nested={false}
          triggerClassName={tile}
          onOpenChange={onPausar}
          onSaved={() => {
            void load();
            router.refresh();
          }}
        />
      );
    return (
      <button key={id} type="button" onClick={() => act(id)} className={`${tile} ${id === "whatsapp" ? "is-chat" : danger(id) ? "is-danger" : ""}`}>
        {busy === id ? <span className="spin" aria-hidden="true" /> : <Icon name={ICON[id]} size={18} />}
        {ACAO_LABEL[id]}
      </button>
    );
  });

  let body: ReactNode;
  if (etapa === "cancelar" && a) {
    body = (
      <NotifyAsk
        danger
        busy={busy === "cancelar"}
        title={`Cancelar o horário de ${a.clientName} às ${a.start}?`}
        confirmLabel="Cancelar horário"
        checkboxLabel={futureWithPhone ? undefined : null}
        onConfirm={cancelar}
        onBack={() => setEtapa(null)}
      />
    );
  } else if (etapa === "recusar") {
    body = (
      <NotifyAsk
        danger
        busy={busy === "recusar"}
        title={`Recusar o pedido de ${aviso.client?.name ?? "cliente"}?`}
        text="O horário volta a ficar livre."
        confirmLabel="Recusar pedido"
        checkboxLabel={null}
        onConfirm={recusar}
        onBack={() => setEtapa(null)}
      />
    );
  } else if (etapa === "aceitar" && a && detail?.asked) {
    const asked = detail.asked;
    body = (
      <NotifyAsk
        busy={busy === "aceitar"}
        title={`Mudar ${a.clientName.split(/\s+/)[0]} para ${slotLabel(asked.date, asked.time, new Date())}?`}
        confirmLabel="Aceitar horário"
        checkboxLabel={a.hasPhone && isFuture(asked.date, asked.time) ? undefined : null}
        onConfirm={aceitar}
        onBack={() => setEtapa(null)}
      />
    );
  } else if (etapa === "remarcar" && a) {
    body = (
      <Remarcar
        appointment={a}
        onDone={(texto, desfaz) => {
          done(texto, desfaz);
          router.refresh();
        }}
        onBack={() => setEtapa(null)}
        onError={(code) => {
          setError(code);
          void load();
        }}
        outroDia={
          <EditAppointmentSheet
            id={a.id}
            clientName={a.clientName}
            serviceId={a.serviceId}
            serviceName={a.serviceName}
            date={a.date}
            start={a.start}
            minutes={a.minutes}
            nested={false}
            noPhone={!a.hasPhone}
            label="Outro dia"
            triggerClassName="btn-glass flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold"
            onOpenChange={onPausar}
            onSaved={() => {
              done("Horário remarcado");
              router.refresh();
            }}
          />
        }
      />
    );
  } else {
    body = (
      <>
        {a ? (
          <div>
            <span className={`rounded-full px-2.5 py-1 text-[13px] font-bold ${STATUS_PILL[a.statusTone]}`}>{a.statusText}</span>
          </div>
        ) : null}
        {needsDetail && !detail ? (
          loadError ? (
            <div role="alert" className="grid gap-2 rounded-2xl bg-fail-bg p-3 text-sm font-semibold text-fail">
              {messageFor(loadError)}
              <Botao type="button" onClick={() => void load()} className="btn-glass min-h-11 rounded-full px-4 font-bold text-fg">
                Tentar de novo
              </Botao>
            </div>
          ) : (
            <div className="grid gap-2" aria-busy="true" aria-label="Carregando o aviso">
              <div className="skel h-5 rounded-xl" />
              <div className="skel h-12 rounded-full" />
            </div>
          )
        ) : null}
        {detail ? (
          <dl className="nt-fatos">
            {avisoFatos(detail, new Date()).map((f) => (
              <div key={f.label}>
                <dt>{f.label}</dt>
                <dd>{f.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {sugestao && (!needsDetail || detail) ? <p className="nt-sugestao">{sugestao(detail)}</p> : null}
        {acoes.principal ? (
          <Botao
            type="button"
            data-ajuda={acoes.principal.id === "confirmar" ? "confirmar-no-sino" : undefined}
            disabled={!!busy}
            aria-busy={busy === acoes.principal.id}
            onClick={() => act(acoes.principal!.id)}
            className={primary}
          >
            {busy === acoes.principal.id ? <span className="spin" aria-hidden="true" /> : <Icon name={ICON[acoes.principal.id]} size={18} />}
            {acoes.principal.label}
          </Botao>
        ) : null}
        {acoes.outras.length ? (
          <fieldset disabled={!!busy} className="min-w-0">
            {glass ? (
              <div role="group" aria-label="Outras ações" data-glass-host="" className="vidro vidro-claro grupo-vidro w-full">
                <Vidro parado />
                <div>{group}</div>
              </div>
            ) : (
              <div role="group" aria-label="Outras ações" className="grid auto-cols-fr grid-flow-col gap-2">
                {group}
              </div>
            )}
          </fieldset>
        ) : null}
        <button type="button" className="nt-vista" onClick={onRead}>
          Marcar como vista
        </button>
      </>
    );
  }

  return (
    <li
      ref={ref}
      data-tone={aviso.tone}
      className="nt-card aviso-row"
      style={{
        transform: `translateX(${x}px)`,
        opacity: Math.max(0.2, 1 - Math.abs(x) / 320),
        transition: dragging ? "none" : "transform 0.3s var(--spring), opacity 0.3s",
      }}
    >
      <div className="nt-topo" style={{ touchAction: "pan-y" }} onPointerDown={down} onPointerMove={onMove} onPointerUp={end} onPointerCancel={end}>
        <button
          data-ajuda=""
          type="button"
          className="nt-abre"
          aria-expanded={open}
          onClick={() => {
            // Arrastou: não é toque
            if (!moved.current) onToggle();
          }}
        >
          {lead}
          <span className="min-w-0 flex-1">
            <b className="nt-tit">{aviso.title}</b>
            <span className="nt-dica">{aviso.hint}</span>
          </span>
          <span className={`nt-seta ${open ? "is-aberta" : ""}`} aria-hidden="true">
            <Icon name="chevronRight" size={18} />
          </span>
        </button>
      </div>
      <div className="nt-gaveta" data-aberta={open || undefined} inert={!open}>
        <div>
          {mounted ? (
            <div className="nt-corpo">
              {shownError ? (
                <p role="alert" className="rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail">
                  {messageFor(shownError)}
                </p>
              ) : null}
              {body}
            </div>
          ) : null}
        </div>
      </div>
    </li>
  );
}

/** Iniciais da cliente (nome + sobrenome) na cor fixa dela, com o selo do tipo de aviso no canto. */
function ClientAvatar({ client, icon, tint }: { client: { id: string; name: string }; icon: Aviso["icon"]; tint: Tint }) {
  const c = avatarColor(client.id);
  return (
    <span aria-hidden="true" className="relative grid size-10 shrink-0">
      <span
        className="grid size-10 place-content-center rounded-full text-sm font-bold"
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
