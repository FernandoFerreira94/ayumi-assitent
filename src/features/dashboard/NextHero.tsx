"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { use } from "react";
import { GlassFill } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { EditAppointmentSheet } from "@/features/appointments/EditAppointmentSheet";
import { useValuesHidden } from "@/features/finance/hide-values";
import { ChatGlyph, ChatSheet } from "@/features/messaging/ChatSheet";
import { formatBRL, formatTime, todayStr } from "@/lib/dates";
import { leftLabel, progressPct } from "./day-line";
import { DrawerGlass } from "./drawer-glass";
import type { NextInfo } from "./next";
import { appointmentHref, untilLabel } from "./rules";
import { NEXT_STATUS } from "./ui";
import { initials, useNow } from "./use-now";

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "28 nov", no fuso do estúdio. */
const dayMonth = (d: Date) => {
  const [, month, day] = todayStr(d).split("-").map(Number);
  return `${day} ${MONTHS[month - 1]}`;
};

/** Cartão do próximo na gaveta: quanto falta em destaque, o que lembrar do cliente e as ações. */
export function NextHero({ next, isToday }: { next: NextInfo; isToday: boolean }) {
  const t = useTranslations("painel");
  const now = useNow();
  const masked = useValuesHidden() !== false;
  // A gaveta pode ficar aberta até a hora chegar: o relógio também decide
  const current = isToday && (next.current || (now !== null && now >= next.startsAt));
  const title = !isToday ? t("proximo.primeiroDia") : current ? t("proximo.atendendo") : t("proximo.cliente");
  const start = formatTime(next.startsAt);
  const when = !isToday || !now ? start : current ? leftLabel(next.endsAt, now, t) : untilLabel(next.startsAt, now, t);
  const color = next.serviceColor || "lav";
  const status = NEXT_STATUS[next.status];
  const progress = current && now ? progressPct(next.startsAt, next.endsAt, now) : null;
  const notes = [next.clientNotes, next.appointmentNotes].filter(Boolean).join(" · ");
  // Com vidro, Conversa, Remarcar e Ficha viram um corpo só com divisórias. Só as classes mudam: os botões não
  // remontam (a folha aberta por um deles continua quando o vidro sai)
  const glass = use(DrawerGlass);
  const tile = glass ? "action-tile next-ac" : "btn-glass action-tile next-tile";

  return (
    <section aria-label={title} className="next-hero">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="next-label">{title}</p>
          <p className="next-when">{when}</p>
        </div>
        <span
          aria-hidden="true"
          className="next-avatar is-big"
          style={{ background: `var(--svc-${color}-soft)`, color: `var(--svc-${color}-ink)` }}
        >
          {initials(next.clientName)}
        </span>
      </div>
      {progress === null ? null : (
        <div className="next-progress" role="progressbar" aria-label={t("destaque.andamento")} aria-valuenow={progress}>
          <i style={{ width: `${progress}%` }} />
        </div>
      )}
      <p className="next-name mt-3">{next.clientName}</p>
      <p className="next-service">{next.serviceName}</p>
      <p className="next-meta">
        {when === start ? t("proximo.ate", { hora: formatTime(next.endsAt) }) : t("proximo.intervalo", { de: start, ate: formatTime(next.endsAt) })} ·{" "}
        <b data-money>{masked ? "R$ •••" : formatBRL(next.priceCents)}</b>
      </p>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {status ? <span className={`next-badge ${status.cls}`}>{t(`status.${next.status}`)}</span> : null}
        <span className="next-badge bg-soft text-primary-text">
          {next.visits === 0 ? t("proximo.primeiraVisita") : t("proximo.visita", { n: next.visits + 1 })}
        </span>
        {next.noShows > 0 ? (
          <span className="next-badge bg-wait-bg text-wait">
            {next.noShows} {next.noShows === 1 ? t("proximo.falta") : t("proximo.faltas")}
          </span>
        ) : null}
      </div>
      {next.lastVisit ? (
        <p className="next-memory">
          <Icon name="clock" size={15} />
          <span data-money>
            {t("destaque.ultimaEm")}{" "}{dayMonth(next.lastVisit.startsAt)}
            {next.spentCents === null ? "" : ` ${t("proximo.jaGastou", { valor: masked ? "R$ •••••" : formatBRL(next.spentCents) })}`}
          </span>
        </p>
      ) : null}
      {notes ? (
        <p className="next-notes">
          <Icon name="pencil" size={15} />
          <span>
            <span className="sr-only">{t("proximo.observacao")}{" "}</span>
            {notes}
          </span>
        </p>
      ) : null}
      {current ? (
        <Link
          href={appointmentHref(next.startsAt, next.appointmentId, todayStr())}
          data-glass-host={glass || undefined}
          className={glass ? "next-primary is-vidro" : "btn-tint next-primary"}
        >
          {glass ? <GlassFill kind="action" /> : null}
          <Icon name="checkCircle" size={18} />
          {t("destaque.concluir")}
        </Link>
      ) : null}
      <div
        role={glass ? "group" : undefined}
        aria-label={glass ? t("acoesAtendimento") : undefined}
        data-glass-host={glass || undefined}
        className={glass ? "next-grupo" : "mt-3.5 grid grid-cols-3 gap-2"}
      >
        {glass ? <GlassFill kind="clear" /> : null}
        <ChatSheet clientId={next.clientId} clientName={next.clientName} phone={next.phone} triggerClassName={`${tile} is-chat`}>
          <ChatGlyph />
          {t("proximo.conversa")}
        </ChatSheet>
        <EditAppointmentSheet
          id={next.appointmentId}
          clientName={next.clientName}
          serviceId={next.serviceId}
          serviceName={next.serviceName}
          price={masked ? undefined : formatBRL(next.priceCents)}
          professionalId={next.professionalId}
          date={todayStr(next.startsAt)}
          start={start}
          minutes={Math.round((next.endsAt.getTime() - next.startsAt.getTime()) / 60_000)}
          nested={false}
          noPhone={!next.phone}
          optedOut={next.optedOut}
          triggerClassName={tile}
        />
        <Link href={`/clientes?q=${encodeURIComponent(next.clientName)}`} className={tile}>
          <Icon name="user" size={18} />
          {t("destaque.ficha")}
        </Link>
      </div>
    </section>
  );
}
