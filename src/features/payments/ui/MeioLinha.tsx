"use client";

import { Icon, IconTile, type IconName } from "@/components/ui/Icon";
import { LinkButton } from "@/features/public-booking/LinkGlass";

/** Um meio de receber: ícone, nome, selo "Em uso" e o botão da vez. Usado no Agendamento online e em Pagamentos. */
export function MeioLinha({
  icon,
  tint,
  nome,
  linha,
  emUso,
  caiu,
  acao,
  ocupado,
  onAcao,
  onAbrir,
}: {
  icon: IconName;
  tint: "blue" | "teal";
  nome: string;
  linha: string;
  emUso: boolean;
  caiu?: boolean;
  acao: string | null;
  ocupado: boolean;
  onAcao: () => void;
  onAbrir: () => void;
}) {
  return (
    <div className={`ao-meio ${caiu ? "is-caiu" : emUso ? "is-uso" : ""}`}>
      <button type="button" className="ao-meio-corpo" onClick={onAbrir} aria-label={`${nome}. ${emUso ? "Em uso. " : ""}${linha}`}>
        <IconTile name={icon} tint={tint} size="lg" />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <b>{nome}</b>
            {emUso ? (
              <span className="ao-selo">
                <Icon name="check" size={13} />
                Em uso
              </span>
            ) : null}
          </span>
          <span className={`block break-words text-sm font-semibold ${caiu ? "text-fail" : "text-muted"}`}>{linha}</span>
        </span>
      </button>
      {acao ? (
        <LinkButton tone={caiu ? "primary" : "light"} glass="min-h-11 shrink-0 text-sm" onClick={onAcao} disabled={ocupado}>
          {ocupado ? <span className="spin" aria-hidden /> : null}
          <span>{acao}</span>
        </LinkButton>
      ) : (
        <Icon name="chevronRight" size={18} className="shrink-0 text-muted" />
      )}
    </div>
  );
}
