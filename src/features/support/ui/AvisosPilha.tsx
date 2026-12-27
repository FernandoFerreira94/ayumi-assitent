"use client";

import Link from "next/link";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { GlassFill } from "@/components/ui/GlassFill";
import { Icon, IconTile } from "@/components/ui/Icon";
import { useGlass } from "@/features/glass/useGlass";
import { dismissPlatformNotice } from "../actions";
import type { PlatformNotice } from "../rules";
import { CurtirAviso } from "./CurtirAviso";
import { NoticeCard } from "./NoticeCard";

type Notice = Pick<PlatformNotice, "id" | "title" | "body" | "tone" | "liked">;
type Waiting = { number: number; title: string };
type Cards = { notices: Notice[]; news: number | null; waiting?: Waiting | null };
const ticketHref = (n: number) => `/ajustes/suporte?chamado=${n}`;
const WAITING_TITLE = "A equipe espera sua resposta";
const waitingLine = (t: Waiting) => `Chamado #${t.number}: ${t.title}`;

function Answer({ number }: { number: number }) {
  return (
    <Link
      href={ticketHref(number)}
      className="btn-tint inline-flex min-h-11 shrink-0 items-center rounded-full px-4 text-sm font-bold"
    >
      Responder
    </Link>
  );
}

/** Avisos do topo do Painel: um cartão por aviso; com a chave, o vidro (2 ou mais viram pilha). */
export function NoticeList({ notices, news, waiting }: Cards) {
  const glass = useGlass();
  if (glass) return <Pile notices={notices} news={news} waiting={waiting} />;
  return (
    <div className="mb-4 grid gap-2">
      {waiting ? (
        <div className="flex min-h-14 items-center gap-3 rounded-2xl bg-wait-bg px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="font-bold leading-tight text-wait">{WAITING_TITLE}</p>
            <p className="line-clamp-2 text-sm font-semibold wrap-anywhere">{waitingLine(waiting)}</p>
          </div>
          <Answer number={waiting.number} />
        </div>
      ) : null}
      {news ? (
        <Link href={ticketHref(news)} className="glass flex min-h-14 items-center gap-3 rounded-2xl px-4 py-3">
          <span aria-hidden="true" className="size-2.5 shrink-0 rounded-full bg-primary" />
          <span className="min-w-0 flex-1">
            <span className="block font-bold leading-tight">Novidade no chamado #{news}</span>
            <span className="block text-sm font-semibold text-muted">Toque para ler.</span>
          </span>
        </Link>
      ) : null}
      {notices.map((n) => (
        <NoticeCard key={n.id} id={n.id} title={n.title} body={n.body} tone={n.tone} />
      ))}
    </div>
  );
}

/** Fechada, mostra só o primeiro (o importante vem na frente) e as bordas dos de trás; "Ver todos" abre a lista. */
function Pile({ notices, news, waiting }: Cards) {
  const [open, setOpen] = useState(false);
  const [gone, setGone] = useState<string[]>([]);

  async function dismiss(id: string) {
    setGone((g) => [...g, id]);
    const res = await dismissPlatformNotice(id).catch(() => null);
    if (res?.ok) return;
    setGone((g) => g.filter((x) => x !== id));
    notify.error(res && !res.ok ? res.code : "NETWORK", () => dismiss(id));
  }

  const left = notices.filter((n) => !gone.includes(n.id));
  const cards = [
    ...(waiting ? [<WaitingItem key="espera" ticket={waiting} />] : []),
    ...left.filter((n) => n.tone === "important").map((n) => <NoticeItem key={n.id} notice={n} onDismiss={() => dismiss(n.id)} />),
    ...(news ? [<TicketItem key="chamado" ticket={news} />] : []),
    ...left.filter((n) => n.tone !== "important").map((n) => <NoticeItem key={n.id} notice={n} onDismiss={() => dismiss(n.id)} />),
  ];
  if (!cards.length) return null;
  const many = cards.length > 1;
  const stacked = many && !open;
  return (
    <section aria-labelledby={many ? "avisos-topo" : undefined} className="mb-4">
      {many ? (
        <div className="flex min-h-11 items-center justify-between gap-2 pl-2">
          <h2 id="avisos-topo" className="font-bold">
            Avisos ({cards.length})
          </h2>
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="min-h-11 rounded-full px-3 text-sm font-bold text-primary-text"
          >
            {open ? "Recolher" : "Ver todos"}
          </button>
        </div>
      ) : null}
      <ul className="avisos-pilha" data-atras={stacked ? Math.min(cards.length - 1, 2) : undefined}>
        {stacked ? cards[0] : cards}
      </ul>
    </section>
  );
}

function NoticeItem({ notice: { id, title, body, tone, liked }, onDismiss }: { notice: Notice; onDismiss: () => void }) {
  const important = tone === "important";
  return (
    <li data-glass-host="" className="aviso-vidro glass">
      <GlassFill kind="clear" parado />
      <IconTile name={important ? "alert" : "megaphone"} tint={important ? "orange" : "lavender"} />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-bold leading-snug">
          {important ? "Importante: " : ""}
          {title}
        </h3>
        <p className="whitespace-pre-line text-sm font-semibold leading-snug text-muted">{body}</p>
        {important ? null : <CurtirAviso id={id} title={title} liked={!!liked} />}
      </div>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={`Fechar aviso: ${title}`}
        className="grid size-11 shrink-0 place-items-center rounded-full active:bg-soft"
      >
        <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </li>
  );
}

/** Sem x: só some quando a pessoa responde. Sem `GlassFill`, para a cor de espera continuar. */
function WaitingItem({ ticket }: { ticket: Waiting }) {
  return (
    <li className="aviso-vidro aviso-espera glass">
      <IconTile name="alert" tint="orange" />
      <div className="min-w-0 flex-1">
        <h3 className="text-sm font-bold leading-snug text-wait">{WAITING_TITLE}</h3>
        <p className="line-clamp-2 text-sm font-semibold leading-snug wrap-anywhere">{waitingLine(ticket)}</p>
      </div>
      <span className="mr-2 flex">
        <Answer number={ticket.number} />
      </span>
    </li>
  );
}

/** Sem x: a novidade some quando o chamado é lido. */
function TicketItem({ ticket }: { ticket: number }) {
  return (
    <li data-glass-host="" className="aviso-vidro glass">
      <GlassFill kind="clear" parado />
      <IconTile name="message" tint="blue" />
      <Link href={ticketHref(ticket)} className="min-w-0 flex-1 after:absolute after:inset-0 after:rounded-[24px] after:content-['']">
        <span className="block text-sm font-bold leading-snug">Novidade no chamado #{ticket}</span>
        <span className="block text-sm font-semibold leading-snug text-muted">Toque para ler.</span>
      </Link>
      <span className="grid size-11 shrink-0 place-items-center text-muted">
        <Icon name="external" size={16} />
      </span>
    </li>
  );
}
