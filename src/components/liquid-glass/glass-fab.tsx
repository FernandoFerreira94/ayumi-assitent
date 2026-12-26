'use client'

// GlassFab (WebCode) — botão flutuante que abre as ações em leque vertical, cada uma no seu vidro.
//
//   <GlassFab label="Novo" actions={[{ label: 'Agendamento', icon: <Calendar />, onSelect: abrir }]} className="fixed right-5 bottom-5" />
//
// Esc, um toque fora ou escolher uma ação fecham. O foco volta para o botão.

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { GlassButton } from './glass-button'
import { GlassLayer, followGlass } from './glass-layer'
import { GlassIcon } from './glass-kit'

export type GlassFabAction = { label: string; icon?: ReactNode; onSelect: () => void }

export type GlassFabProps = {
  /** Nome do botão principal. */
  label: string
  actions: readonly GlassFabAction[]
  /** De que lado as ações se alinham (padrão `end`: canto direito). */
  align?: 'start' | 'end'
  /** Cor do botão principal. */
  buttonClassName?: string
  tint?: number
  className?: string
}

const CSS = `
@keyframes glass-fab-in{from{opacity:0;transform:translateY(16px) scale(.8)}}
[data-glass-fab-action]{animation:glass-fab-in .32s cubic-bezier(.2,1.2,.4,1) both;animation-delay:calc(var(--i) * 35ms)}
@media (prefers-reduced-motion:reduce){[data-glass-fab-action]{animation:glass-fade .15s ease-out both}}
`

export function GlassFab({ label, actions, align = 'end', buttonClassName = 'bg-primary text-primary-foreground', tint = 0.8, className = '' }: GlassFabProps) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const rootRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!open || !root) return
    followGlass(root)
    const outside = (event: Event) => {
      if (!root.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setOpen(false)
      mainRef.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const end = align === 'end'
  return (
    <div ref={rootRef} className={`relative inline-flex ${className}`}>
      <style href="glass-fab" precedence="default">
        {CSS}
      </style>
      {open && (
        <ul id={id} aria-label={label} className={`absolute bottom-full mb-3 flex flex-col-reverse gap-2.5 ${end ? 'right-0 items-end' : 'left-0 items-start'}`}>
          {actions.map((action, i) => (
            <li key={action.label} data-glass-fab-action="" style={{ '--i': i } as CSSProperties}>
              <GlassButton
                size="lg"
                tint={tint}
                icon={action.icon}
                iconPosition="start"
                onClick={() => {
                  setOpen(false)
                  mainRef.current?.focus()
                  action.onSelect()
                }}
              >
                {action.label}
              </GlassButton>
            </li>
          ))}
        </ul>
      )}
      <button
        ref={mainRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        data-glass-host=""
        onClick={() => setOpen(!open)}
        className={`flex size-14 cursor-pointer items-center justify-center rounded-full select-none ${buttonClassName}`}
      >
        <GlassLayer material="tinted" />
        <GlassIcon name="plus" className={`size-6 transition-transform duration-300 ease-out motion-reduce:transition-none ${open ? 'rotate-45' : ''}`} />
      </button>
    </div>
  )
}

export default GlassFab
