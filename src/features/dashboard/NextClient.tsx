"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Cartao } from "@/components/ui/Cartao";
import { EditAppointmentSheet } from "@/features/appointments/EditAppointmentSheet";
import { useValuesHidden } from "@/features/finance/hide-values";
import { CHAT_BUTTON, ChatGlyph, ChatSheet } from "@/features/messaging/ChatSheet";
import { formatBRL, formatShortDate, formatTime, todayStr } from "@/lib/dates";
import type { Dashboard } from "./data";
import { appointmentHref, untilLabel } from "./rules";
import { BOX, BOX_LINK, BOX_TITLE, NEXT_STATUS } from "./ui";
import { initials, useNow } from "./use-now";

/**
 * Caixa "Próxima cliente" do Painel no desktop/tablet: quem é, quando, se confirmou e o que vale lembrar
 * dela (visitas, última visita, observações), com a conversa e o remarcar em folha por cima da tela.
 */
export function NextClient({ next, isToday }: { next: Dashboard["next"]; isToday: boolean }) {
  const t = useTranslations("painel");
  const now = useNow();
  const masked = useValuesHidden() !== false;
  if (!next) {
    return (
      <Cartao aria-label={isToday ? t("proximo.cliente") : t("proximo.primeiro")} className={BOX}>
        <h2 className={BOX_TITLE}>{isToday ? t("proximo.cliente") : t("proximo.primeiro")}</h2>
        <p className="py-3 text-sm font-semibold text-muted">
          {isToday ? t("proximo.ninguemHoje") : t("proximo.nenhumDia")}
        </p>
      </Cartao>
    );
  }
  const status = NEXT_STATUS[next.status];
  const color = next.serviceColor || "lav";
  const date = todayStr(next.startsAt);
  const notes = [next.clientNotes, next.appointmentNotes].filter(Boolean).join(" · ");
  const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-sm font-bold";
  const title = !isToday ? t("proximo.primeiro") : next.current ? t("proximo.atendendo") : t("proximo.cliente");

  return (
    <Cartao aria-label={title} className={BOX}>
      <h2 className={BOX_TITLE}>
        {title}
        <Link href={`/clientes?q=${encodeURIComponent(next.clientName)}`} className={BOX_LINK}>
          {t("proximo.abrirFicha")}
          <Icon name="arrowRight" size={14} />
        </Link>
      </h2>
      <Link
        href={appointmentHref(next.startsAt, next.appointmentId, todayStr())}
        aria-label={t("proximo.abrirAgendamento", { nome: next.clientName })}
        className="flex items-center gap-4 rounded-2xl"
      >
        <span
          aria-hidden="true"
          className="grid size-14 shrink-0 place-items-center rounded-full text-lg font-bold"
          style={{ background: `var(--svc-${color}-soft)`, color: `var(--svc-${color}-ink)` }}
        >
          {initials(next.clientName)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-xl font-bold">{next.clientName}</p>
          <p className="truncate text-sm font-semibold text-muted">
            {formatTime(next.startsAt)}–{formatTime(next.endsAt)} · {next.serviceName} ·{" "}
            <span data-money>{masked ? "R$ •••" : formatBRL(next.priceCents)}</span>
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs font-bold">
            {status ? <span className={`rounded-full px-2.5 py-1 ${status.cls}`}>{t(`status.${next.status}`)}</span> : null}
            <span className="rounded-full bg-soft px-2.5 py-1 text-primary-text">
              {next.visits === 0 ? t("proximo.primeiraVisita") : t("proximo.visita", { n: next.visits + 1 })}
            </span>
            {next.noShows > 0 ? (
              <span className="rounded-full bg-wait-bg px-2.5 py-1 text-wait">
                {next.noShows} {next.noShows === 1 ? t("proximo.falta") : t("proximo.faltas")}
              </span>
            ) : null}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-2xl font-bold text-primary-text" aria-live="polite">
            {!isToday ? formatTime(next.startsAt) : next.current ? t("proximo.agora") : now ? untilLabel(next.startsAt, now, t) : formatTime(next.startsAt)}
          </p>
          {next.after ? (
            <p className="text-xs font-semibold text-muted">
              {t("proximo.depois")}{" "}{next.after.name.split(/\s+/)[0]} {formatTime(next.after.startsAt)}
            </p>
          ) : null}
        </div>
      </Link>

      <dl className="mt-4 grid grid-cols-3 gap-3 border-t border-dashed border-line pt-3 text-xs font-semibold text-muted">
        <div>
          <dt>{t("proximo.ultimaVisita")}</dt>
          <dd className="truncate text-sm font-bold text-fg">
            {next.lastVisit ? `${formatShortDate(todayStr(next.lastVisit.startsAt))} · ${next.lastVisit.service}` : "—"}
          </dd>
        </div>
        <div>
          <dt>{t("proximo.concluidas")}</dt>
          <dd className="text-sm font-bold text-fg">{next.visits}</dd>
        </div>
        {next.spentCents === null ? null : (
          <div>
            <dt>{t("proximo.gastou")}</dt>
            <dd className="text-sm font-bold text-fg" data-money>
              {masked ? "R$ •••••" : formatBRL(next.spentCents)}
            </dd>
          </div>
        )}
      </dl>

      {notes ? (
        <p className="mt-3 rounded-xl bg-wait-bg px-3 py-2 text-sm font-semibold text-wait">
          <span className="sr-only">{t("proximo.observacao")}{" "}</span>
          {notes}
        </p>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        <ChatSheet clientId={next.clientId} clientName={next.clientName} phone={next.phone} triggerClassName={`${btn} ${CHAT_BUTTON}`}>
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
          date={date}
          start={formatTime(next.startsAt)}
          minutes={Math.round((next.endsAt.getTime() - next.startsAt.getTime()) / 60_000)}
          nested={false}
          noPhone={!next.phone}
          optedOut={next.optedOut}
          triggerClassName={`${btn} btn-glass`}
        />
      </div>
    </Cartao>
  );
}
