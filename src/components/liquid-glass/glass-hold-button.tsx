'use client'

// GlassHoldButton (WebCode) — segure para confirmar: a cor enche o vidro e, cheia, a ação acontece.
//
//   <GlassHoldButton onConfirm={cancelar} doneLabel="Cancelado">Segure para cancelar</GlassHoldButton>
//
// Quem não consegue segurar toca duas vezes: o primeiro toque pede a confirmação, o segundo confirma.
// Para ação de pagar ou enviar, prefira GlassSlideToConfirm; este é para apagar, cancelar e encerrar.
import { useTranslations } from "next-intl";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'

import { GlassLayer, GlassSwap } from './glass-layer'
import { CLEAR } from './glass-kit'

export type GlassHoldButtonProps = {
  children: ReactNode
  onConfirm: () => void
  /** Quanto segurar, em ms (padrão 1100). */
  duration?: number
  /** O que dizer depois do primeiro toque curto. */
  againLabel?: string
  /** O que dizer depois de confirmado (some em 2 s). Sem ele, volta ao texto inicial. */
  doneLabel?: string
  icon?: ReactNode
  /** Cor que enche o botão e a do texto por cima dela. */
  fillClassName?: string
  disabled?: boolean
  tint?: number
  className?: string
}

type Stage = 'idle' | 'armed' | 'done'
/** Mais curto que isto é um toque, não uma tentativa de segurar (ms). */
const TAP = 250

export function GlassHoldButton({ children, onConfirm, duration = 1100, againLabel: again, doneLabel, icon, fillClassName = 'bg-red-700 text-white', disabled = false, tint = 0.75, className = '' }: GlassHoldButtonProps) {
  const t = useTranslations("ui");
  const againLabel = again ?? t("kit.confirmarDeNovo");
  const [stage, setStage] = useState<Stage>('idle')
  const fillRef = useRef<HTMLSpanElement>(null)
  const run = useRef<{ fill: Animation; at: number } | null>(null)

  useEffect(() => {
    if (stage === 'idle') return
    const id = setTimeout(() => setStage('idle'), stage === 'armed' ? 4000 : 2000)
    return () => clearTimeout(id)
  }, [stage])
  useEffect(() => () => run.current?.fill.cancel(), [])

  const confirm = () => {
    run.current?.fill.cancel()
    run.current = null
    setStage(doneLabel ? 'done' : 'idle')
    onConfirm()
  }
  const start = () => {
    if (disabled || run.current || stage === 'done' || !fillRef.current) return
    const fill = fillRef.current.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0 0 0)' }], { duration, easing: 'linear', fill: 'both' })
    fill.onfinish = confirm
    run.current = { fill, at: performance.now() }
  }
  /** Soltou antes do fim: um toque curto arma (ou confirma, se já armado); o resto só esvazia. */
  const release = (tapped = true) => {
    const held = run.current
    if (!held) return
    run.current = null
    held.fill.onfinish = null
    if (tapped && performance.now() - held.at < TAP) {
      held.fill.cancel()
      tap()
    } else {
      held.fill.updatePlaybackRate(-3)
      held.fill.onfinish = () => held.fill.cancel()
    }
  }
  const tap = () => {
    if (disabled || stage === 'done') return
    if (stage === 'armed') confirm()
    else setStage('armed')
  }

  const text = stage === 'armed' ? againLabel : stage === 'done' ? doneLabel : children
  const holds = (event: KeyboardEvent) => event.key === ' ' || event.key === 'Enter'
  return (
    <button
      type="button"
      disabled={disabled}
      data-glass-host=""
      onPointerDown={(event: PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0) return
        event.currentTarget.setPointerCapture(event.pointerId)
        start()
      }}
      onPointerUp={() => release()}
      onPointerCancel={() => release(false)}
      onKeyDown={(event) => {
        if (!holds(event)) return
        event.preventDefault()
        if (!event.repeat) start()
      }}
      onKeyUp={(event) => {
        if (!holds(event)) return
        event.preventDefault()
        release()
      }}
      onBlur={() => release(false)}
      // Só chega aqui sem ponteiro nem tecla: o leitor de tela "clicando" no botão.
      onClick={(event) => event.detail === 0 && tap()}
      onContextMenu={(event) => event.preventDefault()}
      className={`inline-flex h-12 shrink-0 cursor-pointer touch-manipulation items-center justify-center rounded-full px-6 text-[15px] font-semibold whitespace-nowrap select-none disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:size-[18px] [&_svg]:shrink-0 ${CLEAR} ${className}`}
    >
      <GlassLayer tint={tint} pull={false} pulse={stage} />
      <span aria-live="polite" className="inline-flex items-center gap-2">
        {icon}
        <GlassSwap>{text}</GlassSwap>
      </span>
      <span ref={fillRef} aria-hidden style={{ clipPath: 'inset(0 100% 0 0)' }} className={`pointer-events-none absolute inset-0 flex items-center justify-center gap-2 rounded-full ${fillClassName}`}>
        {icon}
        {text}
      </span>
    </button>
  )
}

export default GlassHoldButton
