'use client'

// GlassRating (WebCode) — nota em estrelas sobre vidro. São radios de verdade: setas do teclado e formulário.
//
//   <GlassRating aria-label="Como foi o atendimento?" value={nota} onValueChange={setNota} />
import { useTranslations } from "next-intl";

import { useId, useState } from 'react'

import { GlassLayer } from './glass-layer'
import { CLEAR, GlassIcon, useValue } from './glass-kit'

export type GlassRatingProps = {
  value?: number
  defaultValue?: number
  onValueChange?: (value: number) => void
  /** Quantas estrelas (padrão 5). */
  max?: number
  'aria-label': string
  /** O que cada nota quer dizer, da menor para a maior: aparece ao lado e no leitor de tela. */
  words?: readonly string[]
  /** Cor das estrelas cheias. */
  starClassName?: string
  name?: string
  disabled?: boolean
  tint?: number
  className?: string
}

export function GlassRating({ value, defaultValue = 0, onValueChange, max = 5, words, starClassName = 'text-amber-500', name, disabled = false, tint = 0.75, className = '', ...aria }: GlassRatingProps) {
  const t = useTranslations("ui");
  const id = useId()
  const [now, setNow] = useValue(value, defaultValue, onValueChange)
  const [hover, setHover] = useState(0)
  const shown = hover || now
  return (
    <div
      role="radiogroup"
      aria-label={aria['aria-label']}
      data-glass-host=""
      onPointerLeave={() => setHover(0)}
      className={`inline-flex h-13 items-center rounded-full px-2 ${CLEAR} ${disabled ? 'opacity-50' : ''} ${className}`}
    >
      <GlassLayer tint={tint} pulse={now} pull={false} />
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <label
          key={n}
          onPointerEnter={(event) => event.pointerType === 'mouse' && !disabled && setHover(n)}
          className="relative flex size-9 cursor-pointer items-center justify-center rounded-full has-focus-visible:outline-2 has-focus-visible:outline-solid has-focus-visible:outline-[#3291FF]"
        >
          <input
            type="radio"
            name={name ?? id}
            value={n}
            checked={now === n}
            disabled={disabled}
            onChange={() => setNow(n)}
            aria-label={words?.[n - 1] ? `${t("nota", { n, max })}: ${words[n - 1]}` : t("nota", { n, max })}
            className="absolute inset-0 size-full cursor-pointer opacity-0"
          />
          <GlassIcon name="star" fill={n <= shown} className={`pointer-events-none size-6 transition-transform duration-200 motion-reduce:transition-none ${n <= shown ? `scale-110 ${starClassName}` : 'opacity-60'}`} />
        </label>
      ))}
      {words && (
        <span aria-hidden className="min-w-18 px-2 text-sm font-semibold">
          {words[shown - 1] ?? t("kit.semNota")}
        </span>
      )}
    </div>
  )
}

export default GlassRating
