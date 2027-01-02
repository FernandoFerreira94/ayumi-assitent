'use client'

// GlassPagination (WebCode) — páginas de uma lista: a lente vai até a página escolhida.
//
//   <GlassPagination total={12} page={pagina} onPageChange={setPagina} />
//
// O número de casas é sempre o mesmo, então a barra não muda de largura e os botões não fogem do ponteiro.
import { useTranslations } from "next-intl";

import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control'

import { GlassButton } from './glass-button'
import { GlassLens } from './glass-lens'
import { FOCUS, GlassIcon } from './glass-kit'

export type GlassPaginationProps = {
  total: number
  /** Página atual, a partir de 1. */
  page: number
  onPageChange: (page: number) => void
  'aria-label'?: string
  highlightClassName?: string
  className?: string
}

/** 1 … 5 6 7 … 12: sempre a primeira, a última e as vizinhas. Negativo = reticências. */
export function pagesAround(page: number, total: number): number[] {
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1)
  if (page <= 4) return [1, 2, 3, 4, 5, -1, total]
  if (page >= total - 3) return [1, -1, total - 4, total - 3, total - 2, total - 1, total]
  return [1, -1, page - 1, page, page + 1, -2, total]
}

const CELL = 'w-7 @min-[420px]:w-9'

export function GlassPagination({ total, page, onPageChange, highlightClassName = 'bg-white dark:bg-neutral-700', className = '', ...aria }: GlassPaginationProps) {
  const t = useTranslations("ui");
  return (
    <div className={`@container w-full ${className}`}>
      <nav aria-label={aria['aria-label'] ?? t("kit.paginas")} className="flex items-center justify-center gap-2">
        <GlassButton aria-label={t("kit.paginaAnterior")} disabled={page <= 1} onClick={() => onPageChange(page - 1)} className="w-10 px-0!">
          <GlassIcon name="left" />
        </GlassButton>
        <SegmentedControl<string>
          aria-label={t("kit.pagina")}
          value={String(page)}
          onValueChange={(next) => next !== null && onPageChange(Number(next))}
          data-glass-host=""
          className="relative isolate inline-flex min-w-0 items-center rounded-full bg-black/[0.05] p-1 dark:bg-white/[0.08]"
        >
          <GlassLens value={page} orientation="horizontal" />
          {pagesAround(page, total).map((n) => {
            if (n < 0) {
              return (
                <span key={n} aria-hidden className={`text-center text-sm text-neutral-600 dark:text-neutral-300 ${CELL}`}>
                  …
                </span>
              )
            }
            const selected = n === page
            return (
              <SegmentedControlItem
                key={n}
                value={String(n)}
                aria-label={t("kit.paginaDe", { n, total })}
                className={`relative flex h-8 cursor-pointer items-center justify-center rounded-full text-[13px] font-semibold tabular-nums select-none ${CELL} ${FOCUS} ${selected ? 'text-neutral-900 dark:text-white' : 'text-neutral-600 hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white'}`}
              >
                {selected && <span aria-hidden data-glass-highlight="" className={`absolute inset-0 rounded-full [[data-glass-moving]_&]:opacity-0 ${highlightClassName}`} />}
                <span className="relative z-20">{n}</span>
              </SegmentedControlItem>
            )
          })}
        </SegmentedControl>
        <GlassButton aria-label={t("kit.proximaPagina")} disabled={page >= total} onClick={() => onPageChange(page + 1)} className="w-10 px-0!">
          <GlassIcon name="right" />
        </GlassButton>
      </nav>
    </div>
  )
}

export default GlassPagination
