'use client'

// GlassMagnifier (WebCode) — lupa de vidro que se arrasta sobre uma foto, um mapa ou um texto.
//
//   <GlassMagnifier zoom={2}><img src="/mapa.png" alt="…" /></GlassMagnifier>
//
// A lente aumenta a página de verdade (WebGL2). Sem WebGL2 ela vira só um aro: o conteúdo continua legível.
import { useTranslations } from "next-intl";

import { useId, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'

import { GlassLayer, type GlassOptics } from './glass-layer'
import { clampTo } from './glass-kit'

export type GlassMagnifierProps = {
  children: ReactNode
  /** Quantas vezes maior (padrão 1.8). */
  zoom?: number
  /** Diâmetro da lente em px (padrão 120). */
  size?: number
  /** Onde a lente começa, de 0 a 1 em cada eixo. */
  defaultPosition?: { x: number; y: number }
  /** Nome da lente (padrão "Lupa"). */
  label?: string
  className?: string
}

export function GlassMagnifier({ children, zoom = 1.8, size = 120, defaultPosition = { x: 0.5, y: 0.5 }, label: given, className = '' }: GlassMagnifierProps) {
  const t = useTranslations("ui");
  const label = given ?? t("kit.lupa");
  const rootRef = useRef<HTMLDivElement>(null)
  const lensRef = useRef<HTMLButtonElement>(null)
  const id = useId()
  const [at, setAt] = useState(defaultPosition)
  const grab = useRef<{ x: number; y: number } | null>(null)
  const optics: GlassOptics = { bendMode: 'bezel', zoom, bendDepth: 0.3, refraction: 0.8, dispersion: 0.5, rimShine: 0.7, clearBlur: 0, clearBlurEdge: 0.4, shadow: 1.2 }

  const move = (x: number, y: number) => {
    setAt({ x: clampTo(x, 0, 1), y: clampTo(y, 0, 1) })
    // O vidro lê a página de novo no lugar novo, no mesmo quadro.
    requestAnimationFrame(() => lensRef.current?.dispatchEvent(new Event('glass-measure')))
  }
  const share = (event: PointerEvent) => {
    const box = rootRef.current!.getBoundingClientRect()
    return { x: (event.clientX - box.left) / box.width, y: (event.clientY - box.top) / box.height }
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const by = event.shiftKey ? 0.1 : 0.03
    const to = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] }[event.key]
    if (!to) return
    event.preventDefault()
    move(at.x + to[0], at.y + to[1])
  }
  const onUp = () => {
    grab.current = null
  }

  return (
    <div ref={rootRef} className={`relative isolate ${className}`}>
      {children}
      <button
        ref={lensRef}
        type="button"
        aria-label={label}
        aria-describedby={id}
        data-glass-host=""
        onKeyDown={onKeyDown}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          const p = share(event)
          grab.current = { x: p.x - at.x, y: p.y - at.y }
        }}
        onPointerMove={(event) => {
          if (!grab.current) return
          const p = share(event)
          move(p.x - grab.current.x, p.y - grab.current.y)
        }}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="absolute z-10 cursor-grab touch-none rounded-full border-2 border-white/80 shadow-lg active:cursor-grabbing"
        style={{ width: size, height: size, left: `${at.x * 100}%`, top: `${at.y * 100}%`, marginLeft: -size / 2, marginTop: -size / 2 }}
      >
        <GlassLayer tint={0} pull={false} optics={optics} />
      </button>
      <span id={id} className="sr-only">
        {t("kit.moverLupa")}
      </span>
    </div>
  )
}

export default GlassMagnifier
