import { useTranslations } from "next-intl";
import { SubmitButton } from "@/components/feedback/SubmitButton";
import { formatTime, formatShortDate, todayStr } from "@/lib/dates";
import type { BlockClash } from "./core";

/** Já tem cliente nesses dias: quem é, e a escolha de bloquear mesmo assim. Ninguém é cancelado nem avisado. */
export function BlockClashes({
  total,
  items,
  pending,
  onForce,
  onBack,
}: {
  total: number;
  items: BlockClash[];
  pending: boolean;
  onForce: () => void;
  onBack: () => void;
}) {
  const t = useTranslations("painel");
  return (
    <section role="alert" className="grid gap-3">
      <h3 className="text-base font-bold">
        {total === 1 ? t("bloqueio.umMarcado") : `${total} clientes marcados nesses dias`}
      </h3>
      <ul className="grid gap-2 rounded-2xl bg-soft px-4 py-3">
        {items.map((c) => (
          <li key={c.id} className="text-sm font-semibold break-words">
            <b className="block">{c.clientName}</b>
            <span className="text-muted">
              {formatShortDate(todayStr(c.startsAt))} · {formatTime(c.startsAt)} · {c.serviceName}
            </span>
          </li>
        ))}
        {total > items.length ? <li className="text-sm font-bold">{t("bloqueio.eMais")}{" "}{total - items.length}</li> : null}
      </ul>
      <p className="text-sm font-semibold text-muted">
        {t("bloqueio.ninguem")}
      </p>
      <SubmitButton type="button" onClick={onForce} pending={pending} pendingLabel={t("bloqueio.bloqueando")}>
        {t("bloqueio.resolverDepois")}
      </SubmitButton>
      <button
        type="button"
        onClick={onBack}
        disabled={pending}
        className="min-h-11 rounded-full px-5 text-base font-bold text-primary-text"
      >
        {t("voltar")}
      </button>
    </section>
  );
}
