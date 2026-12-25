'use client'

// GlassChips (WebCode) — filtros em pílulas de vidro; o escolhido ganha cor e um visto.
//
//   <GlassChips aria-label="Serviços" options={[{ value: 'corte', label: 'Corte' }]} value={filtros} onValueChange={setFiltros} />

import type { ReactNode } from 'react'

import { GlassLayer } from './glass-layer'
import { CLEAR, GlassIcon, useValue } from './glass-kit'

export type GlassChipOption = { value: string; label: string; icon?: ReactNode; count?: number }

export type GlassChipsProps = {
  options: readonly GlassChipOption[]
  value?: readonly string[]
  defaultValue?: readonly string[]
  onValueChange?: (value: string[]) => void
  'aria-label': string
  /** `false`: escolher um solta o outro. Padrão `true`. */
  multiple?: boolean
  /** Cor da pílula escolhida. */
  selectedClassName?: string
  tint?: number
  className?: string
}

export function GlassChips({ options, value, defaultValue = [], onValueChange, multiple = true, selectedClassName = 'bg-primary text-primary-foreground', tint = 0.7, className = '', ...aria }: GlassChipsProps) {
  const [now, setNow] = useValue<readonly string[]>(value, defaultValue, (next) => onValueChange?.([...next]))
  const toggle = (v: string) => {
    if (now.includes(v)) setNow(now.filter((x) => x !== v))
    else setNow(multiple ? [...now, v] : [v])
  }
  return (
    <div role="group" aria-label={aria['aria-label']} className={`flex flex-wrap gap-2 ${className}`}>
      {options.map((option) => {
        const on = now.includes(option.value)
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            data-glass-host=""
            onClick={() => toggle(option.value)}
            className={`inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold whitespace-nowrap select-none [&_svg]:size-4 [&_svg]:shrink-0 ${on ? selectedClassName : CLEAR}`}
          >
            {/* Outra chave por estado: o vidro transparente e o colorido são montados do zero. */}
            <GlassLayer key={String(on)} material={on ? 'tinted' : 'clear'} tint={tint} />
            {on ? <GlassIcon name="check" /> : option.icon}
            {option.label}
            {option.count !== undefined && <span className="text-xs font-medium tabular-nums">{option.count}</span>}
          </button>
        )
      })}
    </div>
  )
}

export default GlassChips
