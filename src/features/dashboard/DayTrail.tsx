"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { openNewAppointment } from "@/features/appointments/QuickBook";
import { duration, hhmm, type Span } from "@/features/appointments/timeline";
import { formatTime, todayStr } from "@/lib/dates";
import { trail } from "./day-line";
import { appointmentHref } from "./rules";
import type { LaterItem } from "./TeamNext";
import { NEXT_STATUS } from "./ui";

/** Nome, serviço e situação: o miolo da linha de um atendimento (no trilho e nos blocos de Todas). */
export function LineText({ name, service, status }: { name: string; service: string; status: LaterItem["status"] }) {
  const badge = NEXT_STATUS[status];
  return (
    <span className="next-line-text">
      <b>{name}</b>
      <small>{service}</small>
      {badge ? <span className={`next-badge ${badge.cls}`}>{badge.text}</span> : null}
    </span>
  );
}

/** "Depois": linha do tempo com quem vem e os horários livres entre um e outro, prontos para agendar. */
export function DayTrail({
  later,
  gaps,
  after,
  date,
  professionalId,
}: {
  later: LaterItem[];
  gaps: Span[];
  /** Fim da próxima: daqui para a frente. */
  after: Date;
  date: string;
  professionalId?: string;
}) {
  const t = useTranslations("painel");
  const entries = trail(later, gaps, after);
  if (!entries.length) return null;
  return (
    <>
      <h3 className="next-section">{t("trilha.depois")}</h3>
      <ol className="next-trail">
        {entries.map((e) =>
          e.kind === "free" ? (
            <li key={`free-${e.gap.start}`} className="is-free">
              <time>{hhmm(e.gap.start)}</time>
              <button
                data-ajuda="agendar"
                type="button"
                className="next-free"
                onClick={() => openNewAppointment({ date, time: hhmm(e.gap.start), professionalId })}
              >
                <span>
                  {duration(e.gap)} {e.gap.end - e.gap.start === 60 ? t("trilha.livre") : t("trilha.livres")}
                </span>
                <b>
                  <Icon name="plus" size={15} />
                  {t("agendar")}
                </b>
              </button>
            </li>
          ) : (
            <li key={e.item.id} style={{ "--c": `var(--svc-${e.item.serviceColor || "lav"})` } as React.CSSProperties}>
              <time>{formatTime(e.item.startsAt)}</time>
              <Link href={appointmentHref(e.item.startsAt, e.item.id, todayStr())} className="next-line">
                <LineText name={e.item.clientName} service={e.item.serviceName} status={e.item.status} />
              </Link>
            </li>
          ),
        )}
      </ol>
    </>
  );
}
