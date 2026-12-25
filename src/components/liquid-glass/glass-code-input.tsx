'use client'

// GlassCodeInput (WebCode) — código de verificação: uma casa de vidro por dígito, e a casa responde ao receber o seu.
//
//   <GlassCodeInput aria-label="Código do SMS" length={6} onComplete={(codigo) => conferir(codigo)} />
//
// Por baixo é um campo de texto só: colar, apagar e o preenchimento automático do SMS funcionam sozinhos.

import { useState } from 'react'

import { GlassLayer } from './glass-layer'
import { CLEAR, useValue } from './glass-kit'

export type GlassCodeInputProps = {
  value?: string
  onValueChange?: (value: string) => void
  /** Chamado quando a última casa é preenchida. */
  onComplete?: (value: string) => void
  length?: number
  'aria-label': string
  /** Texto do erro: pinta as casas e é anunciado. */
  error?: string
  disabled?: boolean
  name?: string
  tint?: number
  className?: string
}

export function GlassCodeInput({ value, onValueChange, onComplete, length = 6, error, disabled = false, name, tint = 0.72, className = '', ...aria }: GlassCodeInputProps) {
  const [now, setNow] = useValue(value, '', onValueChange)
  const [focused, setFocused] = useState(false)
  const at = Math.min(now.length, length - 1)
  return (
    <div className={`inline-flex max-w-full flex-col gap-2 ${disabled ? 'opacity-50' : ''} ${className}`}>
      <div className="relative flex gap-2 rounded-2xl outline-offset-4 has-focus-visible:outline-2 has-focus-visible:outline-solid has-focus-visible:outline-[#3291FF]">
        {Array.from({ length }, (_, i) => {
          const ring = error ? 'outline-2 -outline-offset-1 outline-solid outline-red-600' : ''
          return (
            <span key={i} aria-hidden data-glass-host="" className={`flex h-14 w-11 min-w-0 shrink items-center justify-center rounded-2xl text-2xl font-semibold tabular-nums ${CLEAR} ${ring}`}>
              <GlassLayer tint={tint} pulse={now[i]} pull={false} />
              {now[i] ?? (focused && i === at && !error ? <span className="h-6 w-0.5 animate-pulse rounded-full bg-current motion-reduce:animate-none" /> : null)}
            </span>
          )
        })}
        <input
          aria-label={aria['aria-label']}
          aria-invalid={error ? true : undefined}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={length}
          name={name}
          disabled={disabled}
          value={now}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(event) => {
            const next = event.target.value.replace(/\D/g, '').slice(0, length)
            setNow(next)
            if (next.length === length && next !== now) onComplete?.(next)
          }}
          // O texto do campo é invisível: as casas mostram os dígitos e o cursor; o foco contorna o grupo.
          className="absolute inset-0 size-full cursor-text bg-transparent text-base text-transparent caret-transparent opacity-0 outline-none"
        />
      </div>
      <p role="status" className="min-h-5 text-sm font-medium text-red-700 dark:text-red-300">
        {error}
      </p>
    </div>
  )
}

export default GlassCodeInput
