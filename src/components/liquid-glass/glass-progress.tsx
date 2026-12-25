'use client'

// GlassProgress (WebCode) — andamento num tubo: o líquido colorido avança e o número rola junto.
//
//   <GlassProgress label="Enviando fotos" value={62} />

import { useEffect, useRef } from 'react'

import { GlassCounter } from './glass-counter'
import { GlassLayer, followGlass } from './glass-layer'
import { clampTo } from './glass-kit'

export type GlassProgressProps = {
  /** De 0 a `max`. */
  value: number
  max?: number
  label: string
  /** Mostra a porcentagem ao lado do nome (padrão `true`). */
  showValue?: boolean
  size?: 'sm' | 'md' | 'lg'
  /** Cor do líquido. */
  fillClassName?: string
  className?: string
}

const sizes = { sm: 12, md: 18, lg: 28 }

export function GlassProgress({ value, max = 100, label, showValue = true, size = 'md', fillClassName = 'bg-primary', className = '' }: GlassProgressProps) {
  const share = clampTo(value / (max || 1), 0, 1)
  const percent = Math.round(share * 100)
  const tube = useRef<HTMLDivElement>(null)
  // A largura anda por CSS: o vidro é medido a cada quadro enquanto ela muda.
  useEffect(() => {
    if (tube.current) followGlass(tube.current)
  }, [share])
  const height = sizes[size]
  return (
    <div className={`w-full ${className}`}>
      <div className="mb-2 flex items-baseline justify-between gap-3 text-sm font-semibold">
        <span>{label}</span>
        {showValue && (
          <span aria-hidden className="tabular-nums">
            <GlassCounter value={percent} follow locales="pt-BR" />%
          </span>
        )}
      </div>
      <div ref={tube} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)} aria-valuetext={`${percent}%`} className="rounded-full bg-black/10 p-1 shadow-inner dark:bg-white/15">
        <span
          data-glass-host=""
          className={`block rounded-full transition-[width,opacity] duration-500 ease-out motion-reduce:transition-none ${fillClassName}`}
          // Nunca mais estreito que alto: abaixo disso a gota deixaria de ser redonda.
          style={{ height, width: `max(${height}px, ${share * 100}%)`, opacity: share ? 1 : 0 }}
        >
          <GlassLayer material="tinted" swell={false} optics={{ shadow: 0.4 }} />
        </span>
      </div>
    </div>
  )
}

export default GlassProgress
