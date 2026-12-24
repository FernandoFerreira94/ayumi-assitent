'use client'

// Base do lote 2 da coleção Liquid Glass (WebCode): o que os componentes novos repetem.
// O motor e o GlassLayer são do Liquid Glass UI (MIT); estes componentes são da WebCode.

import { useCallback, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'

/** Visual do vidro transparente antes de o motor desenhar, e o definitivo sem WebGL2. */
export const CLEAR =
  'border border-black/10 bg-white/70 text-neutral-900 shadow-sm backdrop-blur-md dark:border-white/15 dark:bg-neutral-900/70 dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900'

/** Foco de um botão que está dentro do vidro (o do próprio vidro já vem do GlassLayer). */
export const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-[#3291FF]'

/** Botão sem fundo, dentro de um corpo de vidro. */
export const PLAIN = `inline-flex shrink-0 cursor-pointer items-center justify-center rounded-full select-none disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:shrink-0 ${FOCUS}`

/** Vidro que segura texto: mais cobertura e desfoque, para ler sobre qualquer fundo. */
export const READABLE = { tint: 0.82, blur: 4 }

export const clampTo = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Arredonda para o passo mais próximo, sem o resto de ponto flutuante (0.1 + 0.2). */
export const toStep = (value: number, min: number, max: number, step: number) =>
  clampTo(Number((Math.round((value - min) / step) * step + min).toFixed(6)), min, max)

/** Valor por prop ou interno: o componente funciona com e sem `value`. */
export function useValue<T>(value: T | undefined, initial: T, onChange?: (value: T) => void) {
  const [own, setOwn] = useState(initial)
  const controlled = value !== undefined
  const change = useRef(onChange)
  change.current = onChange
  const set = useCallback(
    (next: T) => {
      if (!controlled) setOwn(next)
      change.current?.(next)
    },
    [controlled],
  )
  return [controlled ? value : own, set] as const
}

/** Teclas de um `role="slider"`. Devolve o novo valor, ou `null` se a tecla não é dele. */
export function sliderKey(event: KeyboardEvent, value: number, { min, max, step }: { min: number; max: number; step: number }) {
  const page = Math.max(step, (max - min) / 10)
  const next = {
    ArrowRight: value + step,
    ArrowUp: value + step,
    ArrowLeft: value - step,
    ArrowDown: value - step,
    PageUp: value + page,
    PageDown: value - page,
    Home: min,
    End: max,
  }[event.key]
  if (next === undefined) return null
  event.preventDefault()
  return toStep(next, min, max, step)
}

const PATHS = {
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6L6 18',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  down: 'M5 9l7 7 7-7',
  up: 'M12 19V5M5.5 11.5L12 5l6.5 6.5',
  menu: 'M4 8h16M4 16h16',
  erase: 'M9 5h11v14H9l-6-7zM12 9.5l5 5M17 9.5l-5 5',
  sides: 'M9 7l-5 5 5 5M15 7l5 5-5 5',
  star: 'M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z',
  heart: 'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z',
  play: 'M8 5.5v13l11-6.5z',
  pause: 'M8.5 6v12M15.5 6v12',
  back: 'M18 6v12l-9-6zM6 6v12',
  next: 'M6 6v12l9-6zM18 6v12',
} as const

export type GlassIconName = keyof typeof PATHS

/** Os poucos ícones do lote, em traço, para nenhum componente depender de uma biblioteca. */
export function GlassIcon({ name, fill = false, className = 'size-4', style }: { name: GlassIconName; fill?: boolean; className?: string; style?: CSSProperties }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" fill={fill ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={name === 'pause' ? 3.5 : 2} strokeLinecap="round" strokeLinejoin="round" className={className} style={style}>
      <path d={PATHS[name]} />
    </svg>
  )
}
