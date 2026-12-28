"use client";

import { Aba, Abas } from "@/components/ui/Abas";
import { Folha } from "@/features/public-booking/online/sheets";
import type { AgentPatch } from "../config-rules";
import { EMOJI_LABEL, EMOJIS, preview, TONE_LABEL, TONES, type Voice } from "../voice";

const TAB = "min-h-11 rounded-xl px-1 text-sm font-bold";

function Choice<T extends string>({ label, options, names, value, onPick }: { label: string; options: readonly T[]; names: Record<T, string>; value: T; onPick: (v: T) => void }) {
  return (
    <div className="grid gap-2">
      <h3 className="font-bold">{label}</h3>
      <Abas papel="group" label={label} value={value} antes="grid grid-cols-3 gap-1 rounded-2xl bg-bg p-1" className="grid grid-cols-3">
        {options.map((o) => (
          <Aba key={o} on={value === o} aria-pressed={value === o} antes={`${TAB} ${value === o ? "bg-surface" : "text-muted"}`} className={TAB} onClick={() => value !== o && onPick(o)}>
            {names[o]}
          </Aba>
        ))}
      </Abas>
    </div>
  );
}

/** Personalidade e emojis, com a frase de exemplo. Cada toque salva. */
export function VoiceSheet({ open, onClose, voice, onPick }: { open: boolean; onClose: () => void; voice: Voice; onPick: (patch: AgentPatch) => void }) {
  return (
    <Folha aberta={open} fecha={onClose} titulo="Jeito de falar" desc="Muda o tom. O que a IA pode fazer continua igual.">
      <div className="grid gap-4">
        <Choice label="Personalidade" options={TONES} names={TONE_LABEL} value={voice.tone} onPick={(tone) => onPick({ tone })} />
        <Choice label="Emojis" options={EMOJIS} names={EMOJI_LABEL} value={voice.emoji} onPick={(emoji) => onPick({ emoji })} />
        <p aria-label="Exemplo" aria-live="polite" className="rounded-2xl rounded-bl-md bg-soft px-4 py-3 text-base font-semibold">
          {preview(voice)}
        </p>
      </div>
    </Folha>
  );
}
