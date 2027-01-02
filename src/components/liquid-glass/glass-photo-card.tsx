'use client'

// GlassPhotoCard (WebCode) — foto com legenda de vidro que sobe para mostrar o resto.
//
//   <GlassPhotoCard media={<img …/>} title="Corte e escova" meta="R$ 120 · 1h10" details="Inclui lavagem…" />
import { useTranslations } from "next-intl";

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

import { GlassCard } from './glass-card'
import { followGlass } from './glass-layer'
import { GlassIcon, PLAIN } from './glass-kit'

export type GlassPhotoCardProps = {
  media: ReactNode
  title: string
  meta?: string
  /** O que aparece quando a legenda abre. */
  details?: ReactNode
  /** Um botão ou link, no fim dos detalhes. */
  action?: ReactNode
  defaultOpen?: boolean
  /** Tamanho e cantos são seus. */
  className?: string
}

export function GlassPhotoCard({ media, title, meta, details, action, defaultOpen = false, className = 'aspect-[4/5] w-full max-w-xs rounded-[32px]' }: GlassPhotoCardProps) {
  const t = useTranslations("ui");
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  const root = useRef<HTMLElement>(null)
  useEffect(() => {
    if (root.current) followGlass(root.current)
  }, [open])
  return (
    <article ref={root} aria-labelledby={`${id}-t`} className={`relative isolate overflow-hidden ${className}`}>
      <div className="absolute inset-0 [&>*]:size-full [&_img]:object-cover">{media}</div>
      <GlassCard slack={{ y: 200, fixedWidth: true }} className="absolute! inset-x-2.5 bottom-2.5 rounded-[24px] p-3.5">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <h3 id={`${id}-t`} className="truncate text-base leading-snug font-semibold">
              {title}
            </h3>
            {meta && <p className="truncate text-sm font-medium">{meta}</p>}
          </div>
          {details && (
            <button type="button" aria-expanded={open} aria-controls={id} aria-label={open ? t("kit.recolher") : t("kit.verDetalhes")} onClick={() => setOpen(!open)} className={`size-10 bg-current/10 ${PLAIN}`}>
              <GlassIcon name="down" className={`size-5 transition-transform duration-300 motion-reduce:transition-none ${open ? '' : 'rotate-180'}`} />
            </button>
          )}
        </div>
        {details && (
          <div id={id} inert={!open} className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr] opacity-0'}`}>
            <div className="min-h-0 overflow-hidden">
              <div className="pt-2 text-sm leading-snug">{details}</div>
              {action && <div className="pt-3 pb-1">{action}</div>}
            </div>
          </div>
        )}
      </GlassCard>
    </article>
  )
}

export default GlassPhotoCard
