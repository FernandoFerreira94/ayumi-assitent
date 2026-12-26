"use client";

import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";
import type { GuideOutcome, WalletGuide } from "./rules";

const TONE: Record<GuideOutcome["tone"], string> = {
  ok: "text-ok",
  keep: "text-primary-text",
  same: "text-muted",
};

/** Texto com trechos **assim** em negrito (os números das regras). */
function Rich({ text }: { text: string }) {
  return text.split("**").map((part, i) =>
    i % 2 ? (
      <strong key={i} className="font-extrabold text-primary-text">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

/** "Como funciona": o que é crédito, o caminho do agendamento em 3 passos, cada situação e os lembretes. */
export function WalletRulesSheet({ guide, className = "" }: { guide: WalletGuide; className?: string }) {
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} repositionInputs={false}>
      <Drawer.Trigger
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-primary-text ${className}`}
      >
        <Icon name="compass" size={16} />
        Como funciona
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="pb-1 text-xl font-bold">Como funciona</Drawer.Title>
            <Drawer.Description className="pb-4 text-base font-semibold text-muted">{guide.intro}</Drawer.Description>

            <ol className="grid gap-0 pb-4" aria-label="Passo a passo">
              {guide.steps.map((s, i) => (
                <li key={s.title} className="relative flex gap-3 pb-4 last:pb-0">
                  {i < guide.steps.length - 1 ? (
                    <span aria-hidden="true" className="absolute left-5 top-11 h-[calc(100%-2.75rem)] w-0.5 bg-line" />
                  ) : null}
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-on-primary">
                    <Icon name={s.icon} size={20} />
                  </span>
                  <p className="min-w-0 pt-0.5">
                    <span className="block font-bold">
                      {i + 1}. {s.title}
                    </span>
                    <span className="block text-sm font-semibold text-muted">
                      <Rich text={s.text} />
                    </span>
                  </p>
                </li>
              ))}
            </ol>

            {guide.groups.map((g) => (
              <section key={g.title} className="pb-4">
                <h3 className="pb-2 text-xs font-bold uppercase tracking-wide text-muted">{g.title}</h3>
                <ul className="grid gap-2">
                  {g.items.map((o) => (
                    <li key={o.when} className="rounded-2xl bg-surface px-4 py-2.5">
                      <span className="block text-sm font-bold">
                        <Rich text={o.when} />
                      </span>
                      <span className={`block text-sm font-bold ${TONE[o.tone]}`}>{o.result}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}

            <ul className="grid gap-1.5 rounded-2xl bg-soft px-4 py-3 pb-3">
              {guide.notes.map((n) => (
                <li key={n} className="flex gap-2 text-sm font-semibold">
                  <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                  <span>
                    <Rich text={n} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
