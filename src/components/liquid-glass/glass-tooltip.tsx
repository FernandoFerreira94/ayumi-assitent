'use client'

// GlassTooltip (WebCode) — dica curta numa gota de vidro, no ponteiro parado ou no foco do teclado.
//
//   <GlassTooltip text="Duplicar"><button aria-label="Duplicar">…</button></GlassTooltip>
//
// Só texto de apoio: no toque não há como parar o ponteiro, então nada essencial pode morar aqui.

import { cloneElement, useEffect, useId, useRef, useState, type FocusEvent, type PointerEvent, type ReactElement } from 'react'

import { GlassLayer } from './glass-layer'
import { CLEAR } from './glass-kit'

export type GlassTooltipProps = {
  text: string
  /** Um elemento que recebe foco (botão ou link). */
  children: ReactElement<{ 'aria-describedby'?: string }>
  side?: 'top' | 'bottom'
  /** Espera antes de abrir pelo ponteiro, em ms (padrão 350). */
  delay?: number
  tint?: number
  className?: string
}

const CSS = `
@keyframes glass-tip-in{from{opacity:0;transform:translateY(var(--tip-from)) scale(.85)}}
[data-glass-tip]{animation:glass-tip-in .26s cubic-bezier(.2,1.2,.4,1) both}
@media (prefers-reduced-motion:reduce){[data-glass-tip]{animation:glass-fade .15s ease-out both}}
`

export function GlassTooltip({ text, children, side = 'top', delay = 350, tint = 0.82, className = '' }: GlassTooltipProps) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const timer = useRef(0)
  const later = (next: boolean, wait: number) => {
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setOpen(next), wait)
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setOpen(false)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  const top = side === 'top'
  return (
    <span
      className={`relative inline-flex ${className}`}
      onPointerEnter={(event: PointerEvent) => event.pointerType === 'mouse' && later(true, delay)}
      // A espera curta deixa o ponteiro passar do botão para a dica sem ela sumir.
      onPointerLeave={() => later(false, 100)}
      onPointerDown={() => later(false, 0)}
      onFocus={(event: FocusEvent) => event.target.matches(':focus-visible') && later(true, 0)}
      onBlur={() => later(false, 0)}
    >
      {cloneElement(children, { 'aria-describedby': open ? id : undefined })}
      {open && (
        <span className={`absolute left-1/2 z-50 w-max max-w-60 -translate-x-1/2 ${top ? 'bottom-full pb-2.5' : 'top-full pt-2.5'}`}>
          <span id={id} role="tooltip" data-glass-tip="" data-glass-host="" style={{ '--tip-from': top ? '8px' : '-8px' } as React.CSSProperties} className={`block rounded-[18px] px-3.5 py-2 text-center text-[13px] leading-snug font-semibold ${CLEAR}`}>
            <GlassLayer tint={tint} blur={4} swell={false} />
            {text}
          </span>
        </span>
      )}
    </span>
  )
}

export default GlassTooltip
