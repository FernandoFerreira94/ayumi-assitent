import { useFormat } from "@/i18n/useFormat";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { Cartao } from "@/components/ui/Cartao";
import { NewBlockSheet } from "@/features/blocks/NewBlockSheet";
import type { ProfessionalOption } from "@/features/team/agenda-scope";
import type { Day } from "@/features/hours/slots";
import { NewClientSheet } from "@/features/clients/NewClientSheet";
import { NewExpenseSheet } from "@/features/finance/NewExpenseSheet";
import { SlotButton } from "@/features/hours/SlotButton";
import { DueReturns } from "@/features/returns/DueReturns";
import { formatShortDate, formatTime, todayStr } from "@/lib/dates";
import type { Dashboard } from "./data";
import { NewBookingButton } from "./NewBookingButton";
import { BOX, BOX_LINK, BOX_TITLE } from "./ui";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Row({ icon, tone, title, sub }: { icon: React.ComponentProps<typeof Icon>["name"]; tone: string; title: string; sub?: string }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <span className={`grid size-9 shrink-0 place-items-center rounded-xl ${tone}`} aria-hidden="true">
        <Icon name={icon} size={17} />
      </span>
      <p className="min-w-0 flex-1 text-sm font-bold leading-tight">
        {title}
        {sub ? <span className="block truncate text-xs font-semibold text-muted">{sub}</span> : null}
      </p>
    </li>
  );
}

/** Resumo das pendências; tudo se resolve na tela de Pendências. */
export function PendingCard({ pend }: { pend: Dashboard["pend"] }) {
  const t = useTranslations("painel");
  const fmt = useFormat();
  return (
    <Cartao aria-label={t("lado.pendencias")} className={BOX}>
      <h2 className={BOX_TITLE}>
        {t("lado.pendencias")}
        {pend.total ? (
          <Link href="/pendencias" className={BOX_LINK}>
            {t("lado.resolver")}{pend.total})
            <Icon name="arrowRight" size={14} />
          </Link>
        ) : null}
      </h2>
      {pend.total === 0 ? (
        <p className="flex items-center gap-2 py-2 text-sm font-semibold text-muted">
          <Icon name="checkCircle" size={18} className="text-ok" />
          {t("lado.emDia")}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {pend.toClose ? (
            <Row icon="clock" tone="bg-wait-bg text-wait" title={t("paraFechar", { n: pend.toClose })} sub={t("concluirOuFalta")} />
          ) : null}
          {pend.toReschedule.map((r) => (
            <Row key={r.id} icon="reschedule" tone="bg-fail-bg text-fail" title={t(r.cancel ? "pediuCancelar" : "pediuRemarcar", { nome: r.name.split(/\s+/)[0] })} sub={t("dataHora", { data: fmt.shortDate(todayStr(r.startsAt)), hora: formatTime(r.startsAt) })} />
          ))}
          {pend.toConfirm ? (
            <Row icon="chat" tone="bg-soft text-primary-text" title={t("semConfirmar", { n: pend.toConfirm })} sub={t("aguardandoLembrete")} />
          ) : null}
          {pend.unsynced ? (
            <Row icon="google" tone="bg-soft text-primary-text" title={t("foraGoogle", { n: pend.unsynced })} sub={t("enviarDeNovo")} />
          ) : null}
        </ul>
      )}
    </Cartao>
  );
}

/** Vagas de hoje e amanhã para o primeiro serviço de Vagas; clicar agenda já preenchido. */
export function SlotsCard({ slots }: { slots: Dashboard["slots"] }) {
  const t = useTranslations("painel");
  if (!slots) return null;
  const label = (i: number) => (i === 0 ? t("hoje") : t("amanha"));
  return (
    <Cartao aria-label={t("lado.vagas")} className={BOX}>
      <h2 className={BOX_TITLE}>
        {t("lado.vagas")}
        <Link href="/vagas" className={BOX_LINK}>
          {t("lado.divulgar")}
          <Icon name="arrowRight" size={14} />
        </Link>
      </h2>
      <p className="-mt-1 pb-1 text-xs font-semibold text-muted">{t("lado.para")}{" "}{slots.serviceName}</p>
      {slots.days.map((d, i) => (
        <div key={d.date} className="pt-2">
          <p className="pb-1.5 text-xs font-bold text-muted">{label(i)}</p>
          {d.times.length ? (
            <div className="flex flex-wrap gap-1.5">
              {d.times.map((t) => (
                <SlotButton key={t} date={d.date} time={t} serviceId={slots.serviceId} dayLabel={label(i).toLowerCase()} />
              ))}
            </div>
          ) : (
            <p className="text-sm font-semibold text-muted">{t("lado.semHorario")}</p>
          )}
        </div>
      ))}
    </Cartao>
  );
}

/** Atalhos: as mesmas folhas de sempre, por cima da tela. */
export function ShortcutsCard({
  today,
  block,
}: {
  today: string;
  /** Folha Bloquear: o expediente (data da volta) e, no Empresa, as escolhas. */
  block?: { choices?: ProfessionalOption[]; defaultId?: string; week?: Day[] };
}) {
  const t = useTranslations("painel");
  return (
    <Cartao aria-label={t("lado.atalhos")} className={BOX}>
      <h2 className={BOX_TITLE}>{t("lado.atalhos")}</h2>
      <div className="grid grid-cols-2 gap-2 [&>*]:w-full [&>*]:whitespace-nowrap [&>*]:!px-3">
        <NewBookingButton />
        <NewBlockSheet date={today} today={today} {...block} />
        <NewClientSheet />
        <NewExpenseSheet date={today} today={today} />
      </div>
    </Cartao>
  );
}

export function ReturnsCard({ due }: { due: Dashboard["due"] }) {
  return <DueReturns items={due} />;
}
