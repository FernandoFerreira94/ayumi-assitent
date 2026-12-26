'use client'

// GlassKnob (WebCode) — botão giratório de vidro: gire com o dedo, ou use as setas.
//
//   <GlassKnob aria-label="Volume" value={v} onValueChange={setV} format={(v) => `${v}%`} />
//
// Vale o quanto o dedo girou, não onde ele tocou: encostar não faz o valor pular.

import { useRef, type PointerEvent } from 'react'

import { GlassLayer } from './glass-layer'
import { CLEAR, clampTo, sliderKey, toStep, useValue } from './glass-kit'

export type GlassKnobProps = {
  value?: number
  defaultValue?: number
  onValueChange?: (value: number) => void
  min?: number
  max?: number
  step?: number
  'aria-label': string
  /** Texto no centro e no leitor de tela. */
  format?: (value: number) => string
  /** Diâmetro do vidro em px (padrão 112). */
  size?: number
  /** Cor do arco (a do texto da classe). */
  arcClassName?: string
  disabled?: boolean
  tint?: number
  className?: string
}

/** O arco: 270°, aberto embaixo, a partir de baixo à esquerda. */
const SWEEP = 270
const FROM = -135

export function GlassKnob({ value, defaultValue = 0, onValueChange, min = 0, max = 100, step = 1, format = String, size = 112, arcClassName = 'text-primary', disabled = false, tint = 0.7, className = '', ...aria }: GlassKnobProps) {
  const [now, setNow] = useValue(value, defaultValue, onValueChange)
  const turn = useRef<{ angle: number; value: number } | null>(null)
  const share = (now - min) / (max - min || 1)
  const box = size + 36
  const r = box / 2 - 5
  const round = 2 * Math.PI * r
  const arc = (part: number) => `${(round * SWEEP * part) / 360} ${round}`

  const angleOf = (event: PointerEvent<HTMLElement>) => {
    const b = event.currentTarget.getBoundingClientRect()
    return (Math.atan2(event.clientY - b.top - b.height / 2, event.clientX - b.left - b.width / 2) * 180) / Math.PI
  }
  const onDown = (event: PointerEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    turn.current = { angle: angleOf(event), value: now }
  }
  const onMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!turn.current) return
    const angle = angleOf(event)
    // O menor caminho: passar de 180° para -180° é um passo pequeno, não uma volta.
    const by = ((angle - turn.current.angle + 540) % 360) - 180
    const raw = clampTo(turn.current.value + (by / SWEEP) * (max - min), min, max)
    turn.current = { angle, value: raw }
    const next = toStep(raw, min, max, step)
    if (next !== now) setNow(next)
  }
  const onUp = () => {
    turn.current = null
  }

  return (
    <div className={`relative inline-flex shrink-0 items-center justify-center ${disabled ? 'opacity-50' : ''} ${className}`} style={{ width: box, height: box }}>
      <svg aria-hidden viewBox={`0 0 ${box} ${box}`} className={`absolute inset-0 rotate-135 ${arcClassName}`} fill="none" strokeLinecap="round" strokeWidth={6}>
        <circle cx={box / 2} cy={box / 2} r={r} stroke="currentColor" strokeOpacity={0.2} strokeDasharray={arc(1)} />
        {share > 0 && <circle cx={box / 2} cy={box / 2} r={r} stroke="currentColor" strokeDasharray={arc(share)} />}
      </svg>
      <div
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={aria['aria-label']}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={now}
        aria-valuetext={format(now)}
        aria-disabled={disabled || undefined}
        data-glass-host=""
        onKeyDown={(event) => {
          const next = disabled ? null : sliderKey(event, now, { min, max, step })
          if (next !== null) setNow(next)
        }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className={`flex cursor-grab touch-none items-center justify-center rounded-full select-none active:cursor-grabbing ${CLEAR}`}
        style={{ width: size, height: size }}
      >
        <GlassLayer tint={tint} pull={false} />
        <span aria-hidden className="absolute inset-0" style={{ transform: `rotate(${FROM + SWEEP * share}deg)` }}>
          <span className="absolute top-2.5 left-1/2 h-4 w-1.5 -translate-x-1/2 rounded-full bg-current" />
        </span>
        <span className="text-xl font-semibold tabular-nums">{format(now)}</span>
      </div>
    </div>
  )
}

export default GlassKnob
