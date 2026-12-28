"use client";

import { useMemo, useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { BotaoLink } from "@/components/ui/Botao";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { resendDepositLinkAction, sendBalanceLinkAction } from "../charge-actions";
import { linkResentToast } from "../link-sent-text";
import { PayoutChip } from "./PayoutChip";
import {
  FILTERS,
  filterCounts,
  filterMoves,
  groupByDay,
  methodLabel,
  moveAction,
  moveTitle,
  type MoveFilter,
  type PayMove,
} from "../statement-rules";

const TZ = "America/Sao_Paulo";
const brl = (c: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(c / 100);
const hm = (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit" }).format(d);
const dayHm = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }).format(d) +
  `, ${hm(d)}`;
const ymd = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

/** Quadradinho do tipo: a cor e o desenho dizem o que é antes de ler. */
export function moveTile(m: PayMove): { icon: IconName; tint: Tint } {
  if (m.kind === "refund") return { icon: "undo", tint: "red" };
  if (m.kind === "expired") return { icon: "clock", tint: "gray" };
  if (m.kind === "waiting") return { icon: "clock", tint: "orange" };
  if (m.source === "mercadopago") return { icon: m.method === "cartao" ? "card" : "pix", tint: "blue" };
  if (m.source === "proof") return { icon: "image", tint: "lavender" };
  if (m.source === "done") return { icon: "check", tint: "teal" };
  if (m.source === "package") return { icon: "ticket", tint: "lavender" };
  if (m.source === "credit") return { icon: "coins", tint: "green" };
  if (m.source === "sale") return { icon: "box", tint: "lavender" };
  return { icon: m.method === "cartao" ? "card" : m.method === "dinheiro" ? "coins" : m.method === "pix" ? "pix" : "check", tint: "green" };
}

/** Linha pequena embaixo do valor. */
function sideNote(m: PayMove): string {
  if (m.kind === "refund") return "Devolvido";
  if (m.kind === "expired") return "Vencido";
  if (m.kind === "waiting") return m.expiresAt ? `vence ${hm(m.expiresAt)}` : "Pix próprio";
  if (m.source === "done") return `Ao concluir · ${hm(m.at)}`;
  return `${m.source === "proof" ? "Comprovante" : m.method === "cartao" ? "Cartão" : m.method === "dinheiro" ? "Dinheiro" : "Pix"} · ${hm(m.at)}`;
}

const BADGE: Record<PayMove["kind"], { cls: string; text: string }> = {
  paid: { cls: "bg-ok-bg text-ok", text: "Pago" },
  waiting: { cls: "bg-wait-bg text-wait", text: "Aguardando" },
  expired: { cls: "bg-soft text-muted", text: "Link vencido" },
  refund: { cls: "bg-fail-bg text-fail", text: "Devolvido" },
};

const amountCls = (m: PayMove) =>
  m.kind === "paid" ? "text-ok" : m.kind === "refund" ? "text-fail" : m.kind === "expired" ? "text-muted" : "";
const amountText = (m: PayMove) => (m.kind === "refund" ? `− ${brl(m.cents)}` : brl(m.cents));

/** "sáb. 5 · 14:00": curto para caber na linha do celular. */
const shortDay = (d: Date) =>
  `${new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "short", day: "numeric" }).format(d).replace(",", "")} · ${hm(d)}`;

function subtitle(m: PayMove) {
  if (m.service && m.startsAt) return `${m.service} · ${shortDay(m.startsAt)}`;
  if (m.source === "sale") return m.service ?? moveTitle(m);
  return moveTitle(m);
}

/** Extrato do mês: filtros em chips, grupos por dia e detalhe numa folha. */
export function PaymentsMoves({ moves, now }: { moves: PayMove[]; now: Date }) {
  const [filter, setFilter] = useState<MoveFilter>("todos");
  const [open, setOpen] = useState<PayMove | null>(null);
  const counts = useMemo(() => filterCounts(moves), [moves]);
  const groups = useMemo(() => groupByDay(filterMoves(moves, filter), now), [moves, filter, now]);

  return (
    <section aria-label="Movimentos" className="grid min-w-0 gap-3">
      <div role="group" aria-label="Filtrar movimentos" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {FILTERS.map((f) => {
          const on = filter === f.id;
          const n = counts[f.id];
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={on}
              onClick={() => setFilter(f.id)}
              className={`escolha inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-base font-bold transition-colors ${
                on ? "border-primary bg-primary text-on-primary" : "border-line bg-surface/80 text-muted"
              }`}
            >
              {f.label}
              {n > 0 ? (
                <span
                  className={`rounded-full px-1.5 text-xs font-bold ${on ? "bg-white/25 text-on-primary" : "bg-soft text-primary-text"}`}
                >
                  {n}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {groups.length === 0 ? (
        <div className="glass grid justify-items-center gap-2 rounded-[1.75rem] px-6 py-10 text-center">
          <IconTile name="wallet" tint="green" size="lg" />
          <p className="text-lg font-bold">{filter === "todos" ? "Nenhum pagamento neste mês" : "Nada aqui neste mês"}</p>
          <p className="max-w-xs text-base font-semibold text-muted">
            {filter === "todos"
              ? "Quando um cliente pagar o sinal ou um atendimento, aparece aqui na hora."
              : "Troque o filtro ou o mês para ver outros movimentos."}
          </p>
        </div>
      ) : (
        groups.map((g) => (
          <div key={g.key} className="grid gap-2">
            <h3 className="px-2 pt-1 text-sm font-bold uppercase tracking-wide text-muted">{g.label}</h3>
            <ul className="glass divide-y divide-line rounded-[1.75rem] px-4">
              {g.items.map((m) => (
                <li key={m.id}>
                  <MoveRow m={m} onOpen={() => setOpen(m)} />
                </li>
              ))}
            </ul>
          </div>
        ))
      )}

      <MoveSheet move={open} onClose={() => setOpen(null)} />
    </section>
  );
}

function MoveRow({ m, onOpen }: { m: PayMove; onOpen: () => void }) {
  const tile = moveTile(m);
  const b = BADGE[m.kind];
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${m.clientName}, ${moveTitle(m)}, ${amountText(m)}`}
      className="grid min-h-16 w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3 text-left md:grid-cols-[auto_minmax(0,1fr)_auto_auto] md:gap-4"
    >
      <IconTile name={tile.icon} tint={tile.tint} size="lg" />
      <span className="min-w-0">
        <span className="block truncate text-[17px] font-bold">{m.clientName}</span>
        <span className="block truncate text-sm font-semibold text-muted">{subtitle(m)}</span>
      </span>
      <span className={`hidden rounded-full px-3 py-1 text-xs font-bold md:inline-block ${b.cls}`}>
        {b.text}
      </span>
      <span className="text-right">
        <span className={`block text-lg font-bold tabular-nums ${amountCls(m)}`}>{amountText(m)}</span>
        <span className={`block text-xs font-semibold ${m.kind === "waiting" ? "text-wait" : "text-muted"}`}>
          {sideNote(m)}
        </span>
      </span>
    </button>
  );
}

function MoveSheet({ move, onClose }: { move: PayMove | null; onClose: () => void }) {
  const side = useSheetSide();
  // Mantém o último aberto enquanto a folha desce
  const [last, setLast] = useState<PayMove | null>(move);
  if (move && move !== last) setLast(move);
  const m = move ?? last;
  return (
    <Drawer.Root open={!!move} onOpenChange={(o) => !o && onClose()} direction={side} repositionInputs={false}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(88dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          {m ? <MoveDetail m={m} onDone={onClose} /> : null}
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

function MoveDetail({ m, onDone }: { m: PayMove; onDone: () => void }) {
  const tile = moveTile(m);
  const b = BADGE[m.kind];
  const action = moveAction(m);
  const [busy, setBusy] = useState(false);
  const [proofBroken, setProofBroken] = useState(false);

  async function resend() {
    if (!m.appointmentId || busy) return;
    setBusy(true);
    const res = await (m.chargeKind === "balance" ? sendBalanceLinkAction : resendDepositLinkAction)(
      m.appointmentId,
    ).catch(() => null);
    setBusy(false);
    if (!res?.ok) {
      notify.error(res ? (res.code === "VALIDATION" ? "UNKNOWN" : res.code) : "NETWORK", resend);
      return;
    }
    notify.success("Novo link enviado", linkResentToast(res.data.expiresLabel));
    onDone();
  }

  const agenda = m.startsAt ? `/agenda?d=${ymd(m.startsAt)}` : null;
  const ficha = `/clientes?q=${encodeURIComponent(m.clientName)}`;

  return (
    <div className={SHEET_SCROLL}>
      <div className="flex items-center gap-3 pr-10 md:pr-12">
        <IconTile name={tile.icon} tint={tile.tint} size="lg" />
        <div className="min-w-0 flex-1">
          <Drawer.Title className="truncate text-xl font-bold">{m.clientName}</Drawer.Title>
          <Drawer.Description className="text-base font-semibold text-muted">{moveTitle(m)}</Drawer.Description>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1 text-sm font-bold ${b.cls}`}>{b.text}</span>
      </div>

      <p className={`mt-4 text-[2.5rem] font-bold leading-none tabular-nums ${amountCls(m)}`}>{amountText(m)}</p>

      <dl className="mt-5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-base">
        {m.service && m.startsAt ? (
          <>
            <dt className="font-semibold text-muted">Horário</dt>
            <dd className="text-right font-bold">
              {m.service} · {dayHm(m.startsAt)}
            </dd>
          </>
        ) : null}
        <dt className="font-semibold text-muted">Forma</dt>
        <dd className="text-right font-bold">{methodLabel(m)}</dd>
        <dt className="font-semibold text-muted">{m.kind === "paid" || m.kind === "refund" ? "Quando" : "Pedido em"}</dt>
        <dd className="text-right font-bold">{dayHm(m.at)}</dd>
        {m.kind === "waiting" && m.expiresAt ? (
          <>
            <dt className="font-semibold text-muted">Link vale até</dt>
            <dd className="text-right font-bold text-wait">{dayHm(m.expiresAt)}</dd>
          </>
        ) : null}
        {m.restCents !== null && m.kind !== "refund" ? (
          <>
            <dt className="font-semibold text-muted">Falta no dia</dt>
            <dd className="text-right font-bold tabular-nums">{m.restCents > 0 ? brl(m.restCents) : "Nada, está pago"}</dd>
          </>
        ) : null}
        {m.reason && m.kind === "refund" ? (
          <>
            <dt className="font-semibold text-muted">Motivo</dt>
            <dd className="text-right font-bold">{m.reason}</dd>
          </>
        ) : null}
      </dl>

      {m.proofId && !proofBroken ? (
        <figure className="mt-5 overflow-hidden rounded-3xl border border-line bg-surface">
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem privada servida pela API, sem otimização */}
          <img
            src={`/api/deposit-proofs/${m.proofId}`}
            alt={`Comprovante de ${m.clientName}`}
            className="max-h-[50dvh] w-full object-contain"
            onError={() => setProofBroken(true)}
          />
        </figure>
      ) : m.proofId ? (
        <p className="mt-4 rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-muted">
          A imagem do comprovante some depois de 90 dias.
        </p>
      ) : null}

      <div className="mt-6 grid gap-2.5 pb-2">
        {action === "resend" ? <PayoutChip className="justify-self-center" /> : null}
        {action === "resend" ? (
          <SubmitButton type="button" pending={busy} pendingLabel="Enviando…" onClick={resend}>
            {m.kind === "expired" ? "Mandar novo link" : "Mandar o link de novo"}
          </SubmitButton>
        ) : null}
        {agenda ? (
          <BotaoLink
            href={agenda}
            className={`flex min-h-13 items-center justify-center rounded-full px-5 text-base font-bold ${
              action === "resend" ? "btn-glass" : "btn-tint"
            }`}
          >
            Ver o horário
          </BotaoLink>
        ) : null}
        {action === "sale" ? (
          <BotaoLink
            href={`/produtos?aba=vendas&venda=${m.saleId}`}
            className="btn-tint flex min-h-13 items-center justify-center rounded-full px-5 text-base font-bold"
          >
            Ver a venda
          </BotaoLink>
        ) : null}
        {m.clientId ? (
          <BotaoLink href={ficha} className="btn-glass flex min-h-13 items-center justify-center rounded-full px-5 text-base font-bold">
            Ficha do cliente
          </BotaoLink>
        ) : null}
      </div>
    </div>
  );
}
