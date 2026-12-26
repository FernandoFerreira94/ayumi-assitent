'use client'

// GlassLevel (WebCode) — nível vertical, como o brilho e o volume da central de controle: arraste em qualquer ponto.
//
//   <GlassLevel aria-label="Brilho" icon={<Sun />} value={v} onValueChange={setV} />

import { useRef, type PointerEvent, type ReactNode } from 'react'

import { GlassLayer } from './glass-layer'
import { CLEAR, clampTo, sliderKey, toStep, useValue } from './glass-kit'

export type GlassLevelProps = {
  value?: number
  defaultValue?: number
  onValueChange?: (value: number) => void
  min?: number
  max?: number
  step?: number
  'aria-label': string
  icon?: ReactNode
  /** Unidade lida no leitor de tela (padrão "%"). */
  unit?: string
  /** Cor do nível e do ícone sobre ele. */
  fillClassName?: string
  disabled?: boolean
  tint?: number
  /** O tamanho é seu; padrão `h-44 w-18`. */
  className?: string
}

export function GlassLevel({ value, defaultValue = 50, onValueChange, min = 0, max = 100, step = 1, icon, unit = '%', fillClassName = 'bg-primary text-primary-foreground', disabled = false, tint = 0.5, className = 'h-44 w-18', ...aria }: GlassLevelProps) {
  const [now, setNow] = useValue(value, defaultValue, onValueChange)
  const drag = useRef<{ y: number; value: number } | null>(null)
  const share = (now - min) / (max - min || 1)
  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    const by = ((drag.current.y - event.clientY) / event.currentTarget.offsetHeight) * (max - min)
    const next = toStep(clampTo(drag.current.value + by, min, max), min, max, step)
    if (next !== now) setNow(next)
  }
  const onUp = () => {
    drag.current = null
  }
  return (
    <div
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={aria['aria-label']}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={now}
      aria-valuetext={`${now}${unit}`}
      aria-disabled={disabled || undefined}
      data-glass-host=""
      onKeyDown={(event) => {
        const next = disabled ? null : sliderKey(event, now, { min, max, step })
        if (next !== null) setNow(next)
      }}
      onPointerDown={(event) => {
        if (disabled || event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { y: event.clientY, value: now }
      }}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      className={`shrink-0 cursor-ns-resize touch-none rounded-[28px] select-none ${CLEAR} ${disabled ? 'opacity-50' : ''} ${className}`}
    >
      <GlassLayer tint={tint} blur={3} pull={false} />
      <span className="absolute inset-x-0 bottom-4 flex justify-center [&_svg]:size-6">{icon}</span>
      {/* O nível é uma janela que corta a cor e uma segunda cópia do ícone: ele muda de cor na linha exata. */}
      <span aria-hidden className="absolute inset-1 overflow-hidden rounded-[24px]">
        <span className={`absolute inset-x-0 bottom-0 overflow-hidden ${fillClassName}`} style={{ height: `${share * 100}%` }}>
          <span className="absolute inset-x-0 bottom-3 flex justify-center [&_svg]:size-6">{icon}</span>
        </span>
      </span>
    </div>
  )
}

export default GlassLevel
