'use client'

// GlassLike (WebCode) — curtir com contagem: o coração enche, o número rola e o vidro responde uma vez.
//
//   <GlassLike count={128} pressed={curtiu} onPressedChange={setCurtiu} />
//
// `count` é o total sem o seu toque; o componente soma 1 quando está curtido.
import { useTranslations } from "next-intl";

import type { ReactNode } from 'react'

import { GlassCounter } from './glass-counter'
import { GlassLayer } from './glass-layer'
import { CLEAR, GlassIcon, useValue } from './glass-kit'

export type GlassLikeProps = {
  pressed?: boolean
  defaultPressed?: boolean
  onPressedChange?: (pressed: boolean) => void
  /** Total dos outros. Sem ele, só o ícone. */
  count?: number
  /** Nome da ação (padrão "Curtir"). */
  label?: string
  /** Outro ícone no lugar do coração; recebe se está ligado. */
  icon?: (pressed: boolean) => ReactNode
  /** Cor do ícone ligado. */
  activeClassName?: string
  tint?: number
  className?: string
}

export function GlassLike({ pressed, defaultPressed = false, onPressedChange, count, label: given, icon, activeClassName = 'text-rose-600', tint = 0.7, className = '' }: GlassLikeProps) {
  const t = useTranslations("ui");
  const label = given ?? t("kit.curtir");
  const [on, setOn] = useValue(pressed, defaultPressed, onPressedChange)
  const total = count === undefined ? undefined : count + (on ? 1 : 0)
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={total === undefined ? label : `${label}, ${total}`}
      data-glass-host=""
      onClick={() => setOn(!on)}
      className={`inline-flex h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full text-sm font-semibold select-none ${total === undefined ? 'w-11' : 'px-4'} ${CLEAR} ${className}`}
    >
      <GlassLayer tint={tint} pulse={on} />
      <span className={`flex transition-transform duration-300 ease-[cubic-bezier(.3,1.8,.5,1)] motion-reduce:transition-none [&_svg]:size-5 ${on ? `scale-115 ${activeClassName}` : ''}`}>
        {icon ? icon(on) : <GlassIcon name="heart" fill={on} className="size-5" />}
      </span>
      {total !== undefined && (
        <span aria-hidden>
          <GlassCounter value={total} follow locales="pt-BR" />
        </span>
      )}
    </button>
  )
}

export default GlassLike
