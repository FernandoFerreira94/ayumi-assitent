import { useTranslations } from "next-intl";
import type { AgendaBlock } from "@/features/appointments/AgendaDay";
import { Icon } from "@/components/ui/Icon";

const dayMonth = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`;

/** Dia inteiro bloqueado: fica no topo do dia, fora da grade, para não esticar as horas nem apertar os atendimentos. */
export function DayBlockBanner({ block, who, onOpen }: { block: AgendaBlock; who?: string; onOpen: () => void }) {
  const t = useTranslations("painel");
  const range = block.range!;
  return (
    <button
      data-ajuda=""
      type="button"
      onClick={onOpen}
      className="glass flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-2.5 text-left"
    >
      <span className="grid size-10 shrink-0 place-content-center rounded-full bg-soft/70 text-primary-text" aria-hidden="true">
        <Icon name="lock" />
      </span>
      <span className="min-w-0 flex-1 break-words">
        <b className="block text-[15px]">{block.reason ?? t("bloqueio.tituloBloqueado")}{" "}{t("bloqueio.diaInteiro")}</b>
        {range.days > 1 ? (
          <span className="block text-xs font-semibold text-muted">
            {t("bloqueio.de")}{" "}{dayMonth(range.from)} a {dayMonth(range.to)} ({range.days}{" "}{t("bloqueio.dias")}
          </span>
        ) : null}
      </span>
      {who ? <span className="max-w-[35%] shrink-0 break-words text-xs font-bold text-primary-text">{who}</span> : null}
    </button>
  );
}
