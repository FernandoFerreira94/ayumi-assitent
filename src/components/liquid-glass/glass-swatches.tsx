'use client'

// GlassSwatches (WebCode) — escolha de cor: a lente passa por cima das amostras e as entorta no caminho.
//
//   <GlassSwatches aria-label="Cor da agenda" value={cor} onValueChange={setCor} colors={[{ value: '#7c3aed', label: 'Roxo' }]} />

import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control'

import { GlassLens } from './glass-lens'
import { FOCUS } from './glass-kit'

export type GlassSwatchesProps = {
  /** `value` é qualquer cor de CSS; `label` é o nome dito pelo leitor de tela. */
  colors: readonly { value: string; label: string }[]
  value: string
  onValueChange: (value: string) => void
  'aria-label': string
  orientation?: 'horizontal' | 'vertical'
  name?: string
  /** O fundo da amostra escolhida é a cor da lente em repouso. */
  highlightClassName?: string
  className?: string
}

export function GlassSwatches({ colors, value, onValueChange, orientation = 'horizontal', name, highlightClassName = 'bg-white dark:bg-neutral-600', className = '', ...aria }: GlassSwatchesProps) {
  const vertical = orientation === 'vertical'
  return (
    <SegmentedControl<string>
      aria-label={aria['aria-label']}
      value={value}
      onValueChange={(next) => next !== null && onValueChange(next)}
      orientation={orientation}
      name={name}
      data-glass-host=""
      className={`relative isolate inline-flex max-w-full rounded-full bg-black/[0.06] p-1 dark:bg-white/[0.1] ${vertical ? 'flex-col' : 'items-center'} ${className}`}
    >
      <GlassLens value={value} orientation={orientation} />
      {colors.map((color) => (
        <SegmentedControlItem key={color.value} value={color.value} aria-label={color.label} className={`relative flex size-10 min-w-0 shrink cursor-pointer items-center justify-center rounded-full ${FOCUS}`}>
          {color.value === value && <span aria-hidden data-glass-highlight="" className={`absolute inset-0 rounded-full [[data-glass-moving]_&]:opacity-0 ${highlightClassName}`} />}
          <span aria-hidden className="relative z-20 size-6 rounded-full" style={{ backgroundColor: color.value }} />
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  )
}

export default GlassSwatches
