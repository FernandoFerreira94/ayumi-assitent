"use client";

import { lazy, useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useSalvo } from "@/components/feedback/useSalvo";
import { Botao } from "@/components/ui/Botao";
import { SaveButton } from "@/components/feedback/SaveButton";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { notify } from "@/components/feedback/toast";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { FichaBlock } from "@/features/fichas/ui/FichaBlock";
import { openReturnPrompt } from "@/features/returns/ReturnPrompt";
import { ChatGlyph, ChatSheet } from "@/features/messaging/ChatSheet";
import { ClientPackages, ClientWallet } from "@/features/wallet/ClientWallet";
import type { ActionResult } from "@/lib/errors";
import { confirmIdentity } from "@/features/native/lock";
import { BirthdayField, InstagramField, PhoneField } from "./ContactFields";
import { grantBirthdayGift } from "./birthday-actions";
import { Dot } from "@/features/team/Dot";
import { isServiceColor } from "@/features/services/catalog";
import { servesLabel, type Serve } from "./serves";
import { removeFromWaitlistAction } from "@/features/waitlist/actions";
import { tagClass } from "@/features/waitlist/queue-tag";
import { WaitlistSheet } from "@/features/waitlist/WaitlistSheet";
import { deleteClient, loadClientCard, updateClient, type ClientCard } from "./actions";
import { formatBRL } from "@/lib/dates";
import { DESK_QUERY, useClientSelection, useDeepLink } from "./ClientsDesk";
import { ClientFixedCard } from "@/features/fixed-slots/ClientFixedCard";
import { HistorySheet } from "./HistorySheet";
import { CheckMark, useBulk } from "./BulkSelect";
import { Icon } from "@/components/ui/Icon";
import { useGlass } from "@/features/glass/useGlass";
import { orOffline } from "@/lib/or-offline";
import { keepTyped } from "@/lib/keep-typed";
import { Reserva } from "@/components/ui/Reserva";

const ClientMenu = lazy(() => import("./ClientGlass").then((m) => ({ default: m.ClientMenu })));
const SegurarVidro = lazy(() => import("@/components/ui/SegurarVidro"));

const input = "min-h-13 w-full rounded-2xl border px-4 text-base font-semibold";
/** Largura de cada botão revelado. */
const BTN = 76;
const LEFT_W = BTN * 2; // Editar + Agendar
const RIGHT_W = BTN; // Excluir
const SWIPE_BTN = "grid shrink-0 grow place-content-center justify-items-center gap-0.5 text-xs font-bold";
/** Borda colorida da linha fechada: avisa que há ação daquele lado, na cor do botão que aparece. */
const EDGE = "pointer-events-none absolute inset-y-0 w-1.5 transition-opacity duration-150";
/** Quanto precisa arrastar para a linha ficar aberta ao soltar. */
const SNAP = 36;
const CLOSE_EVENT = "ayumi:swipe-close";

export type Client = {
  id: string;
  name: string;
  /** Formatado para exibir; "" = sem telefone (ex.: marca pelo Instagram) */
  phone: string;
  /** @ sem a arroba, ou null */
  instagram?: string | null;
  email: string | null;
  optedOut?: boolean;
  /** "05/03" ou null (sem aniversário) */
  birthday?: string | null;
  /** Parabéns pronto para o campo da conversa; null = sem aniversário ou sem telefone */
  congrats?: string | null;
  /** O parabéns cita um presente: abrir a conversa autoriza o presente do ano */
  giftOn?: boolean;
};

/** Linha curta da lista: telefone, senão o @ do Instagram, senão "Sem WhatsApp". */
export const contactHint = (c: Pick<Client, "phone" | "instagram">) =>
  c.phone || (c.instagram ? `@${c.instagram}` : "Sem WhatsApp");

/** Contatos no topo da ficha: telefone (ou "Sem WhatsApp"), @ do Instagram com link para o perfil e e-mail. */
export function ContactLine({ client }: { client: Client }) {
  return (
    <>
      {client.phone || "Sem WhatsApp"}
      {client.instagram ? (
        <>
          {" · "}
          <a
            href={`https://instagram.com/${encodeURIComponent(client.instagram)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-primary-text underline-offset-2 hover:underline"
          >
            @{client.instagram}
          </a>
        </>
      ) : null}
      {client.email ? ` · ${client.email}` : ""}
    </>
  );
}

const icon = {
  viewBox: "0 0 24 24",
  className: "size-6",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.1,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

/**
 * Linha de cliente que desliza como no iPhone: para a direita revela Editar e Agendar,
 * para a esquerda revela só Excluir. As bordas roxa e vermelha mostram o que há de cada lado. Tocar no nome abre o cartão dela; o balão ao lado abre a conversa.
 * Com a linha aberta, o toque só fecha.
 */
export function ClientRow({
  client,
  meta,
  serves,
}: {
  client: Client;
  /** Quem atende; só para dona e gerente, em salão com 2+ profissionais. */
  serves?: Pick<Serve, "name" | "color">[];
  /** Resumo das visitas, só no desktop. */ meta?: string;
}) {
  const selection = useClientSelection();
  const selected = selection?.selectedId === client.id;
  const bulk = useBulk();
  const [x, setX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [card, setCard] = useState(false);
  const drag = useRef<{ id: number; sx: number; sy: number; base: number; live: boolean } | null>(null);
  const moved = useRef(false);
  const xRef = useRef(0);
  const self = useRef<HTMLLIElement>(null);

  const move = (v: number) => {
    xRef.current = v;
    setX(v);
  };

  // Aviso tocado no celular: abre a ficha deste cliente (no desktop, ao lado da lista)
  const { link } = useDeepLink();
  const linked = link?.clientId === client.id;
  const select = selection?.select;
  useEffect(() => {
    if (!linked) return;
    // Espera a tela assentar: no desktop a seleção só existe depois de medir a largura
    const t = setTimeout(() => {
      if (window.matchMedia(DESK_QUERY).matches) select?.(client.id);
      else setCard(true);
    });
    return () => clearTimeout(t);
  }, [linked, client.id, select]);

  // Abrir uma linha fecha as outras
  useEffect(() => {
    const onClose = (e: Event) => {
      if ((e as CustomEvent<Element | null>).detail !== self.current) move(0);
    };
    window.addEventListener(CLOSE_EVENT, onClose);
    return () => window.removeEventListener(CLOSE_EVENT, onClose);
  }, []);

  function onPointerDown(e: React.PointerEvent) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag.current = { id: e.pointerId, sx: e.clientX, sy: e.clientY, base: xRef.current, live: false };
    moved.current = false;
  }

  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (!d.live) {
      // Só vira gesto horizontal quando é claramente horizontal: não briga com a rolagem
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
      d.live = true;
      moved.current = true;
      setDragging(true);
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      window.dispatchEvent(new CustomEvent(CLOSE_EVENT, { detail: self.current }));
    }
    // Resistência além do limite, como a borda elástica do iOS
    const raw = d.base + dx;
    const lim = raw > 0 ? LEFT_W : RIGHT_W;
    const over = Math.abs(raw) - lim;
    const v = over > 0 ? Math.sign(raw) * (lim + over * 0.25) : raw;
    move(v);
  }

  function end(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (!d.live) return;
    setDragging(false);
    const v = xRef.current;
    // Abre se passou do ponto; senão volta. Se já estava aberta, fecha ao puxar de volta.
    move(v > SNAP ? LEFT_W : v < -SNAP ? -RIGHT_W : 0);
  }

  const close = () => move(0);
  // Com o botão à vista a borda não tem mais o que avisar
  const edge = x === 0 ? "opacity-100" : "opacity-0";
  const ease = dragging ? "none" : "transform 0.32s var(--spring), width 0.32s var(--spring)";

  // Modo seleção: a linha inteira marca/desmarca (sem deslizar, sem abrir ficha nem conversa)
  if (bulk?.on) {
    const on = bulk.isSelected(client.id);
    return (
      <li className="relative overflow-hidden rounded-2xl">
        <button
          type="button"
          role="checkbox"
          aria-checked={on}
          onClick={() => bulk.toggle(client.id)}
          className={`glass flex min-h-16 w-full items-center gap-3 rounded-2xl px-4 py-3 text-left transition-transform active:scale-[0.99] ${on ? "outline-2 -outline-offset-2 outline-primary" : ""}`}
        >
          <CheckMark on={on} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold">{client.name}</span>
            <span className="block truncate text-sm font-semibold text-muted">{contactHint(client)}</span>
          </span>
        </button>
      </li>
    );
  }

  return (
    <li ref={self} className="relative overflow-hidden rounded-2xl">
      {/* Editar e Agendar (revelados ao arrastar para a direita) */}
      <div
        className="absolute inset-y-0 left-0 flex overflow-hidden rounded-l-2xl"
        style={{ width: Math.max(x, 0), transition: dragging ? "none" : "width 0.32s var(--spring)" }}
      >
        <button
          type="button"
          tabIndex={x > 0 ? 0 : -1}
          onClick={() => {
            close();
            setEditing(true);
          }}
          className={`${SWIPE_BTN} bg-primary text-on-primary`}
          style={{ flexBasis: BTN }}
        >
          <svg {...icon}>
            <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16Z" />
            <path d="m13.5 6.5 4 4" />
          </svg>
          Editar
        </button>
        <button
          data-ajuda="excluir-cliente"
          type="button"
          tabIndex={x > 0 ? 0 : -1}
          onClick={() => {
            close();
            openNewAppointment({ clientId: client.id });
          }}
          className={`${SWIPE_BTN} bg-soft text-primary-text`}
          style={{ flexBasis: BTN }}
        >
          <svg {...icon}>
            <rect x="3.5" y="5" width="17" height="15" rx="4.5" />
            <path d="M8 3v3.5M16 3v3.5M12 10.5v6M9 13.5h6" />
          </svg>
          Agendar
        </button>
      </div>

      {/* Excluir (revelado ao arrastar para a esquerda); a folha confirma antes */}
      <div
        className="absolute inset-y-0 right-0 flex justify-end overflow-hidden rounded-r-2xl"
        style={{ width: Math.max(-x, 0), transition: dragging ? "none" : "width 0.32s var(--spring)" }}
      >
        <button
          data-ajuda="excluir-cliente"
          type="button"
          tabIndex={x < 0 ? 0 : -1}
          onClick={() => {
            close();
            setDeleting(true);
          }}
          className={`${SWIPE_BTN} bg-fail text-white`}
          style={{ flexBasis: BTN }}
        >
          <svg {...icon}>
            <path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10 11v5M14 11v5" />
          </svg>
          Excluir
        </button>
      </div>

      {/* Linha: o nome abre o cartão da cliente; o balão, a conversa no WhatsApp do salão */}
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        onClickCapture={(e) => {
          // Depois de arrastar, ou com a linha aberta, o toque não abre nada
          if (moved.current || xRef.current !== 0) {
            e.preventDefault();
            e.stopPropagation();
            if (!moved.current) close();
            moved.current = false;
          }
        }}
        style={{ transform: `translateX(${x}px)`, transition: ease, touchAction: "pan-y" }}
        className={`glass relative flex items-center gap-2 overflow-hidden rounded-2xl pr-3 ${selected ? "outline-2 -outline-offset-2 outline-primary" : ""}`}
      >
        <span aria-hidden="true" data-testid="edge-edit" className={`${EDGE} left-0 bg-primary ${edge}`} />
        <span aria-hidden="true" data-testid="edge-delete" className={`${EDGE} right-0 bg-fail ${edge}`} />
        <button
          type="button"
          onClick={() => (selection ? selection.select(client.id) : setCard(true))}
          aria-current={selected ? "true" : undefined}
          className="min-w-0 flex-1 rounded-2xl py-3 pl-4 text-left transition-transform active:scale-[0.99]"
        >
          <span className="block truncate font-bold">{client.name}</span>
          <span className="block truncate text-sm font-semibold text-muted">{contactHint(client)}</span>
          {meta ? <span className="hidden truncate text-xs font-semibold text-muted lg:block">{meta}</span> : null}
          {serves ? (
            <span className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-muted">
              {serves.length ? (
                <span className="flex -space-x-1.5">
                  {serves.slice(0, 3).map((s, i) => (
                    <Dot key={i} name={s.name} color={s.color} size="xs" />
                  ))}
                </span>
              ) : null}
              <span className="truncate">{servesLabel(serves)}</span>
            </span>
          ) : null}
        </button>
        <ChatSheet
          clientId={client.id}
          clientName={client.name}
          phone={client.phone}
          triggerClassName="grid size-11 shrink-0 place-content-center rounded-full bg-soft/70 active:scale-95"
          triggerLabel={`Conversa com ${client.name}`}
        >
          <ChatGlyph />
        </ChatSheet>
      </div>

      <CardSheet
        client={client}
        open={card}
        onOpenChange={setCard}
        onEdit={() => {
          setCard(false);
          setEditing(true);
        }}
        onDelete={() => {
          setCard(false);
          setDeleting(true);
        }}
      />
      <EditSheet client={client} open={editing} onOpenChange={setEditing} />
      <DeleteSheet client={client} open={deleting} onOpenChange={setDeleting} />
    </li>
  );
}

export function EditSheet({
  client,
  open,
  onOpenChange,
}: {
  client: Client;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const side = useSheetSide();
  const [phone, setPhone] = useState(client.phone);
  const { salvar, salvo } = useSalvo();
  const [state, action] = useActionState(async (prev: ActionResult | null, fd: FormData) => {
    const res = await orOffline(updateClient(client.id, prev, fd));
    if (res.ok) {
      await salvo("Cliente atualizado");
      onOpenChange(false);
    } else if (res.code !== "VALIDATION" && res.code !== "PHONE_EXISTS") {
      notify.error(res.code);
    }
    return res;
  }, null);
  const err = state && !state.ok ? state : null;

  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-w-[520px] rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none",
            "sheet z-50",
          )}
        >
          <SidePanelClose />
          <Drawer.Title className="pb-1 text-xl font-bold">Editar cliente</Drawer.Title>
          <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
            Os agendamentos dela continuam como estão.
          </Drawer.Description>
          <form action={action} onReset={keepTyped} className="grid gap-3">
            <label className="grid gap-1 text-sm font-bold">
              Nome
              <input
                name="name"
                required
                autoComplete="off"
                defaultValue={client.name}
                className={input}
                aria-invalid={err?.field === "name"}
              />
              {err?.field === "name" ? (
                <span role="alert" className="text-xs text-primary-text">
                  Informe o nome
                </span>
              ) : null}
            </label>
            <PhoneField phone={phone} setPhone={setPhone} err={err} />
            <InstagramField defaultValue={client.instagram ?? ""} err={err} />
            <BirthdayField defaultValue={client.birthday ?? ""} err={err} />
            <SaveButton pendingLabel="Salvando…" savedLabel="Cliente atualizado" salvar={salvar}>
              Salvar
            </SaveButton>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

export function DeleteSheet({
  client,
  open,
  onOpenChange,
}: {
  client: Client;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const side = useSheetSide();
  const [busy, setBusy] = useState(false);
  const glass = useGlass();

  async function confirm() {
    if (!(await confirmIdentity("Excluir o cliente"))) return;
    setBusy(true);
    const res = await deleteClient(client.id).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      onOpenChange(false);
      notify.success("Cliente excluído");
    } else {
      notify.error(res && !res.ok ? res.code : "NETWORK", () => void confirm());
    }
  }

  const plainDelete = (
    <button
      type="button"
      onClick={() => void confirm()}
      disabled={busy}
      aria-busy={busy}
      className="flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-fail px-5 font-bold text-white disabled:opacity-70"
    >
      {busy ? <span className="spin" aria-hidden="true" /> : null}
      {busy ? "Excluindo…" : "Excluir cliente"}
    </button>
  );
  return (
    <Drawer.Root
      direction={side}
      open={open}
      dismissible={!busy}
      onOpenChange={(v) => {
        if (busy) return;
        onOpenChange(v);
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-w-[520px] rounded-t-3xl px-5 pb-[max(env(safe-area-inset-bottom),20px)] pt-4 outline-none",
            "sheet z-50",
          )}
        >
          <SidePanelClose />
          <Drawer.Title className="pb-1 text-xl font-bold">Excluir {client.name}?</Drawer.Title>
          <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
            Nome, telefone e conversa dela saem do app. Se ela já foi atendida, os horários antigos ficam como
            &quot;Cliente removida&quot; no financeiro. As vendas de produtos ficam no Financeiro, sem o nome. Não dá para
            desfazer.
          </Drawer.Description>
          <div className="grid gap-2">
            {glass ? (
              <Reserva fallback={<div className="skel h-13 rounded-2xl" />} failed={plainDelete}>
                <SegurarVidro busy={busy} onConfirm={() => void confirm()} />
              </Reserva>
            ) : (
              plainDelete
            )}
            <Botao
              type="button"
              onClick={() => onOpenChange(false)}
              disabled={busy}
              className="btn-glass flex min-h-13 items-center justify-center rounded-2xl px-5 font-bold"
            >
              Cancelar
            </Botao>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

/** Cartão da cliente: o que importa antes de agendar ou conversar, e as ações num lugar só. */
function CardSheet({
  client,
  open,
  onOpenChange,
  onEdit,
  onDelete,
}: {
  client: Client;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const side = useSheetSide();
  const { data, failed, retry: load } = useClientCard(client.id, open);

  return (
    <Drawer.Root direction={side} open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            // Sem overflow na própria folha: o vaul põe touch-action none nela e o iPhone travava a rolagem (SHEET_SCROLL)
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
          <Drawer.Title className="text-xl font-bold">{client.name}</Drawer.Title>
          <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
            <ContactLine client={client} />
          </Drawer.Description>
          <ClientCardContent
            client={client}
            card={{ data, failed, retry: load }}
            nested
            onLeave={() => onOpenChange(false)}
            onEdit={onEdit}
            onDelete={onDelete}
          />
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
/**
 * Dados do cartão da cliente. Busca de novo a cada vez que fica ativo (abrir a folha, escolher no desktop):
 * um agendamento novo já aparece. `retry` = "Tentar de novo".
 */
export function useClientCard(clientId: string, active: boolean) {
  const [data, setData] = useState<ClientCard | null>(null);
  const [failed, setFailed] = useState(false);
  /** Muda a cada abertura ou "Tentar de novo" e dispara a busca. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!active) return;
    let alive = true;
    loadClientCard(clientId)
      .catch(() => null)
      .then((res) => {
        if (!alive) return;
        setFailed(!res?.ok);
        if (res?.ok) setData(res.data);
      });
    return () => {
      alive = false;
    };
  }, [active, attempt, clientId]);

  const retry = () => {
    setFailed(false);
    setAttempt((n) => n + 1);
  };
  return { data, failed, retry };
}

/** "Quem atende" na ficha: uma linha por profissional, barra proporcional a quem mais atendeu. */
function ServesBlock({ serves }: { serves: Serve[] }) {
  const max = Math.max(...serves.map((s) => s.done), 1);
  return (
    <section aria-label="Quem atende" className="glass rounded-2xl px-4 py-3">
      <h3 className="text-xs font-bold uppercase tracking-wide text-muted">Quem atende</h3>
      {serves.length === 0 ? <p className="font-semibold text-muted">{servesLabel(serves)}</p> : null}
      <ul className="grid gap-2 pt-1.5">
        {serves.map((s) => (
          <li key={s.professionalId} className="flex items-center gap-2 text-sm font-bold">
            <Dot name={s.name} color={s.color} size="sm" />
            <span className="w-20 shrink-0 overflow-hidden text-ellipsis whitespace-nowrap">{s.name}</span>
            <span aria-hidden="true" className="h-1.5 flex-1 rounded-full bg-soft">
              <span
                className="block h-full rounded-full"
                style={{
                  width: `${(s.done / max) * 100}%`,
                  background: isServiceColor(s.color) ? `var(--svc-${s.color})` : "var(--primary)",
                }}
              />
            </span>
            <span className="shrink-0 text-xs font-semibold text-muted">
              {s.done ? `${s.done} atend.` : s.onlyCreated ? "cadastrou" : "agendado"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Miolo do cartão da cliente (próximo horário, números, retorno, histórico e ações).
 * Usado na folha (celular/tablet) e no painel ao lado da lista (desktop).
 */
export function ClientCardContent({
  client,
  card,
  nested,
  onLeave,
  onEdit,
  onDelete,
}: {
  client: Client;
  card: ReturnType<typeof useClientCard>;
  /** Dentro de uma folha: a conversa abre aninhada. */
  nested: boolean;
  /** Antes de abrir outra folha por cima (agendar, horários do retorno): fecha a atual, se houver. */
  onLeave: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { data, failed, retry: load } = card;
  const glass = useGlass();
  const [history, setHistory] = useState(false);
  // O pedido do aviso vale uma vez: fica guardado aqui e sai do contexto
  const { link, consume } = useDeepLink();
  const [asked] = useState(() => (link?.clientId === client.id ? link : null));
  useEffect(() => {
    if (asked) consume();
  }, [asked, consume]);
  const action = "flex min-h-13 items-center justify-center gap-2 rounded-2xl px-4 font-bold";
  return (
    <>
      {client.optedOut ? (
        <p className="-mt-2 mb-4 text-sm font-semibold text-muted">
          Não recebe lembretes automáticos (respondeu SAIR; volta se responder VOLTAR).
        </p>
      ) : null}

      {failed ? (
        <div
          role="alert"
          className="mb-3 flex items-center justify-between gap-3 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail"
        >
          Não deu para carregar o histórico.
          <button type="button" onClick={load} className="min-h-11 px-2 font-bold underline">
            Tentar de novo
          </button>
        </div>
      ) : data === null ? (
        <div className="mb-3 grid gap-2" aria-busy="true" aria-label="Carregando histórico">
          <div className="skel h-16 rounded-2xl" />
          <div className="skel h-16 rounded-2xl" />
        </div>
      ) : (
        <div className="mb-4 grid gap-2">
          <p className="glass rounded-2xl px-4 py-3">
            <span className="block text-xs font-bold uppercase tracking-wide text-muted">Próximo horário</span>
            {data.next ? (
              <span className="block font-bold first-letter:uppercase">
                {data.next.when} <span className="font-semibold text-muted">· {data.next.service}</span>
              </span>
            ) : (
              <span className="block font-semibold text-muted">Nenhum marcado</span>
            )}
          </p>
          <dl className={`grid gap-2 text-center ${data.spentCents === null ? "grid-cols-2" : "grid-cols-3"}`}>
            {(
              [
                [String(data.visits), data.visits === 1 ? "visita" : "visitas"],
                // Gerente não vê o dinheiro do salão (gasto da cliente)
                ...(data.spentCents === null ? [] : [[formatBRL(data.spentCents), "gastou"] as const]),
                [String(data.noShows), data.noShows === 1 ? "falta" : "faltas"],
              ] as const
            ).map(([value, label]) => (
              // dt antes do dd (ordem do HTML); o valor aparece em cima pelo flex invertido
              <div key={label} className="glass flex flex-col-reverse rounded-2xl px-2 py-3">
                <dt className="text-xs font-semibold text-muted">{label}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
          </dl>
          {data.serves ? <ServesBlock serves={data.serves} /> : null}
          {client.birthday ? (
            <div className="glass flex items-center gap-3 rounded-2xl px-4 py-3">
              <p className="min-w-0 flex-1">
                <span className="block text-xs font-bold uppercase tracking-wide text-muted">Aniversário</span>
                <span className="block font-bold">🎂 {client.birthday}</span>
              </p>
              {client.congrats ? (
                <ChatSheet
                  clientId={client.id}
                  clientName={client.name}
                  phone={client.phone}
                  nested={nested}
                  initialText={client.congrats}
                  onOpenChange={(o) => {
                    if (o && client.giftOn) void grantBirthdayGift(client.id).catch(() => {});
                  }}
                  triggerClassName="btn-tint inline-flex min-h-11 shrink-0 items-center justify-center rounded-full px-4 text-sm font-bold"
                >
                  Mandar parabéns
                </ChatSheet>
              ) : null}
            </div>
          ) : null}
          {data.ret ? (
            <div className="glass flex items-center gap-3 rounded-2xl px-4 py-3">
              <p className="min-w-0 flex-1">
                <span className="block text-xs font-bold uppercase tracking-wide text-muted">Retorno previsto</span>
                <span className="block font-bold first-letter:uppercase">
                  {data.ret.day} <span className="font-semibold text-muted">· {data.ret.service}</span>
                </span>
                {data.ret.late ? <span className="block text-xs font-bold text-wait">Já passou da data</span> : null}
              </p>
              <Botao
                type="button"
                onClick={() => {
                  onLeave();
                  openReturnPrompt({ appointmentId: data.ret!.appointmentId });
                }}
                className="btn-tint min-h-11 shrink-0 rounded-full px-4 text-sm font-bold"
              >
                Ver horários
              </Botao>
            </div>
          ) : null}
          {data.waitlist.length ? (
            data.waitlist.map((w) => <WaitlistLine key={w.id} entry={w} onRemoved={load} />)
          ) : (
            <WaitlistJoinLine client={client} card={data} nested={nested} onAdded={load} />
          )}
          {/* Carteira é dinheiro do salão: só a dona (a gerente e a profissional nem recebem) */}
          {data.salonMoney ? (
            <ClientWallet
              clientId={client.id}
              clientName={client.name}
              wallet={data.wallet}
              nested={nested}
              onChanged={load}
            />
          ) : null}
          <ClientFixedCard
            clientId={client.id}
            packages={data.packages}
            nested={nested}
            openMisses={asked?.fixo}
            version={data}
            onChanged={load}
          />
          {/* Pacotes: todos veem as sessões; vender, só a dona */}
          <ClientPackages
            renewTemplateId={asked?.renovar}
            clientId={client.id}
            clientName={client.name}
            phone={client.phone}
            packages={data.packages}
            linkEnabled={data.linkEnabled}
            nested={nested}
            onChanged={load}
            salonMoney={data.salonMoney}
          />
          {data.history.length ? (
            <section aria-label="Histórico" className="glass rounded-2xl px-4 py-3">
              <h3 className="flex items-baseline justify-between gap-2 pb-1 text-xs font-bold uppercase tracking-wide text-muted">
                Histórico
                {data.averageGap !== null ? (
                  <span className="normal-case tracking-normal">volta a cada ~{data.averageGap} dias</span>
                ) : null}
              </h3>
              <ul className="divide-y divide-line">
                {data.history.map((v, i) => (
                  <li key={i} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0 font-semibold">
                      <span className="first-letter:uppercase inline-block">{v.day}</span>
                      <span className="text-muted"> · {v.service}</span>
                    </span>
                    <span className="shrink-0 text-xs font-semibold text-muted">
                      {v.gapDays === null ? "1ª visita" : `após ${v.gapDays} ${v.gapDays === 1 ? "dia" : "dias"}`}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {data.fichas.map((block) => (
            <FichaBlock
              key={block.kind}
              clientId={client.id}
              clientName={client.name}
              block={block}
              nested={nested}
              onChanged={load}
            />
          ))}
        </div>
      )}

      <div className="grid gap-2">
        <Botao
          type="button"
          onClick={() => {
            onLeave();
            openNewAppointment({ clientId: client.id });
          }}
          className={`btn-tint ${action}`}
        >
          Agendar
        </Botao>
        <div className="grid grid-cols-2 gap-2">
          <ChatSheet
            clientId={client.id}
            clientName={client.name}
            phone={client.phone}
            nested={nested}
            triggerClassName={`btn-glass w-full ${action}`}
          >
            <ChatGlyph />
            Conversar
          </ChatSheet>
          {glass ? (
            <>
              {/* Enquanto o vidro carrega, o botão já ocupa o lugar */}
              <Reserva
                fallback={
                  <span aria-hidden="true" className={`btn-glass w-full ${action}`}>
                    <Icon name="more" size={18} />
                    Mais
                  </span>
                }
                failed={
                  <Botao type="button" onClick={() => setHistory(true)} className={`btn-glass w-full ${action}`}>
                    Histórico
                  </Botao>
                }
              >
                <ClientMenu onHistory={() => setHistory(true)} onEdit={onEdit} onDelete={onDelete} />
              </Reserva>
              <HistorySheet clientId={client.id} clientName={client.name} nested={nested} open={history} onOpenChange={setHistory} />
            </>
          ) : (
            <HistorySheet
              clientId={client.id}
              clientName={client.name}
              nested={nested}
              triggerClassName={`btn-glass w-full ${action}`}
            />
          )}
        </div>
        {glass ? null : (
        <div className="grid grid-cols-2 gap-2">
          <Botao type="button" onClick={onEdit} className={`btn-glass ${action}`}>
            Editar
          </Botao>
          <Botao data-ajuda="excluir-cliente" type="button" onClick={onDelete} className={`btn-glass ${action} text-fail`}>
            Excluir
          </Botao>
        </div>
        )}
      </div>
    </>
  );
}

/** Linha "Lista de espera" da ficha: só existe com entrada valendo; "Tirar da lista" é um toque, sem diálogo. */
function WaitlistLine({
  entry,
  onRemoved,
}: {
  entry: ClientCard["waitlist"][number];
  onRemoved: () => void;
}) {
  const [pending, start] = useTransition();
  function remove() {
    start(async () => {
      const res = await removeFromWaitlistAction(entry.id).catch(() => null);
      if (!res?.ok) {
        notify.error(res && !res.ok ? res.code : "NETWORK");
        return;
      }
      notify.success("Tirado da lista de espera");
      onRemoved();
    });
  }
  return (
    <div className="glass flex items-center gap-3 rounded-2xl px-4 py-3">
      <p className="min-w-0 flex-1">
        <span className="block text-xs font-bold uppercase tracking-wide text-muted">Lista de espera</span>
        <span className="block font-bold">
          {entry.services} <span className="font-semibold text-muted">· {entry.preference}</span>
        </span>
        <span className={`mt-1 inline-block ${tagClass(entry.tag.tone)}`}>{entry.tag.label}</span>
      </p>
      <Botao
        type="button"
        onClick={remove}
        disabled={pending}
        className="btn-tint min-h-11 shrink-0 rounded-full px-4 text-sm font-bold disabled:opacity-70"
      >
        {pending ? "Tirando…" : "Tirar da lista"}
      </Botao>
    </div>
  );
}

/** Sem entrada valendo: a mesma linha oferece "Colocar na lista" (sem precisar ir ao Agendar num dia lotado). */
function WaitlistJoinLine({
  client,
  card,
  nested,
  onAdded,
}: {
  client: Client;
  card: ClientCard;
  nested: boolean;
  onAdded: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="glass flex items-center gap-3 rounded-2xl px-4 py-3">
      <p className="min-w-0 flex-1">
        <span className="block text-xs font-bold uppercase tracking-wide text-muted">Lista de espera</span>
        <span className="block font-semibold text-muted">Avisa você quando abrir um horário</span>
      </p>
      <Botao
        type="button"
        onClick={() => setOpen(true)}
        className="btn-tint min-h-11 shrink-0 rounded-full px-4 text-sm font-bold"
      >
        Colocar na lista
      </Botao>
      <WaitlistSheet
        open={open}
        onOpenChange={setOpen}
        clientId={client.id}
        clientName={client.name}
        serviceIds={card.waitlistServiceIds}
        serviceChoices={card.waitlistServices}
        nested={nested}
        onAdded={onAdded}
      />
    </div>
  );
}
