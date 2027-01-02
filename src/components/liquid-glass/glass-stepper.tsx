'use client'

// GlassStepper (WebCode) — etapas de um fluxo: uma conta de vidro colorido corre pelo trilho até a etapa atual.
//
//   <GlassStepper current={1} steps={[{ label: 'Serviço' }, { label: 'Horário' }, { label: 'Pagamento' }]} />
//
// Só mostra onde a pessoa está; quem avança é o botão do fluxo. `current` = nº de etapas: tudo concluído.
import { useTranslations } from "next-intl";

import { GlassLayer, GlassSwap } from './glass-layer'
import { GlassIcon, clampTo } from './glass-kit'

export type GlassStepperProps = {
  steps: readonly { label: string; hint?: string }[]
  /** Etapa atual, a partir de 0. */
  current: number
  'aria-label'?: string
  /** Cor da conta e do trecho já feito. */
  beadClassName?: string
  className?: string
}

export function GlassStepper({ steps, current, beadClassName = 'bg-primary text-primary-foreground', className = '', ...aria }: GlassStepperProps) {
  const t = useTranslations("ui");
  const last = steps.length - 1
  const at = clampTo(current, 0, last)
  const done = current > last
  // O centro da coluna i, em % da largura: as colunas são iguais.
  const center = (i: number) => ((i + 0.5) / steps.length) * 100
  return (
    <div className={`relative w-full ${className}`}>
      <div aria-hidden className="absolute top-4 h-2 -translate-y-1/2 rounded-full bg-black/10 dark:bg-white/15" style={{ left: `${center(0)}%`, right: `${100 - center(last)}%` }} />
      <div
        aria-hidden
        className={`absolute top-4 h-2 -translate-y-1/2 rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none ${beadClassName}`}
        style={{ left: `${center(0)}%`, width: `${center(at) - center(0)}%` }}
      />
      <ol aria-label={aria['aria-label'] ?? t("kit.etapas")} className="relative flex">
        {steps.map((step, i) => {
          const past = i < at || done
          return (
            <li key={step.label} aria-current={!done && i === at ? 'step' : undefined} className="flex min-w-0 flex-1 flex-col items-center px-1 text-center">
              <span aria-hidden className={`flex size-8 items-center justify-center rounded-full text-sm font-semibold ${past ? beadClassName : 'bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-100'}`}>
                {past ? <GlassIcon name="check" /> : i + 1}
              </span>
              <span className={`mt-3 text-sm leading-tight ${i === at ? 'font-semibold' : 'font-medium opacity-80'}`}>{step.label}</span>
              {step.hint && <span className="mt-0.5 text-xs opacity-80">{step.hint}</span>}
              {past && <span className="sr-only">{t("kit.concluida")}</span>}
            </li>
          )
        })}
      </ol>
      <span aria-hidden className="absolute -top-1 size-10 -translate-x-1/2 transition-[left] duration-500 ease-out motion-reduce:transition-none" style={{ left: `${center(at)}%` }}>
        <span data-glass-host="" className={`flex size-10 items-center justify-center rounded-full text-sm font-semibold ${beadClassName}`}>
          <GlassLayer material="tinted" pulse={current} pull={false} />
          <GlassSwap>{done ? <GlassIcon name="check" /> : String(at + 1)}</GlassSwap>
        </span>
      </span>
    </div>
  )
}

export default GlassStepper
