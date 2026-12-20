import { Icon, tintColor, type IconName, type Tint } from "@/components/ui/Icon";
import type { Bond } from "@/features/team/terms";

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** "R$ 6.082": na Gestão os valores são resumo, sem centavos (o detalhe fica na Equipe e no Financeiro). */
export const brl = (cents: number) => BRL.format(Math.round(cents / 100));

/** "78%"; null (sem expediente ou sem atendimento encerrado) vira "—", nunca 0% nem 100% falso. */
export const pct = (v: number | null) => (v == null ? "—" : `${v}%`);

export const BOND_LABEL: Record<Bond, string> = { employee: "CLT", partner: "Parceria", rent: "Aluguel" };

/** Número pequeno com o rótulo embaixo (os 3 do cartão e os da folha). */
export function Stat({
  value,
  label,
  hint,
  icon,
  tint = "blue",
}: {
  value: string;
  label: string;
  /** Quadradinho colorido acima do número (Meus números): lê sem precisar do rótulo. Decorativo */
  icon?: IconName;
  tint?: Tint;
  /** Linha de variação sob o rótulo ("▼ 2 pontos sobre novembro"); a seta diz o mesmo que a cor */
  hint?: { text: string; tone: string } | null;
}) {
  return (
    <div className="min-w-0">
      {icon ? (
        <span
          aria-hidden="true"
          data-stat-icon
          className="mb-1 grid size-[30px] place-items-center rounded-[10px]"
          style={{ color: tintColor(tint), background: `${tintColor(tint)}1f` }}
        >
          <Icon name={icon} size={16} />
        </span>
      ) : null}
      <b className="block truncate text-lg font-bold tabular-nums">{value}</b>
      <span className="block text-xs font-semibold text-muted">{label}</span>
      {hint ? <span className={`block text-xs font-bold ${hint.tone}`}>{hint.text}</span> : null}
    </div>
  );
}

/** Barrinha de ocupação (decorativa: o número vem sempre escrito ao lado). */
export function OccBar({ value }: { value: number | null }) {
  return (
    <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-soft">
      <span className="block h-full rounded-full bg-primary" style={{ width: `${value ?? 0}%` }} />
    </span>
  );
}
