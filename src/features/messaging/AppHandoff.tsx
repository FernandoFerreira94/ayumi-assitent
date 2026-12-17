"use client";

import { useIsWide } from "@/lib/use-media";
import { MAX_MESSAGE } from "./send";
import type { Handoff } from "./window";

/** Link que abre a conversa no app do WhatsApp (celular) ou no WhatsApp Web, com o texto já escrito. */
export function handoffUrl(phoneDigits: string, text: string, desktop: boolean): string {
  const base = desktop ? `https://web.whatsapp.com/send?phone=${phoneDigits}` : `https://wa.me/${phoneDigits}`;
  if (!text.trim()) return base;
  return `${base}${desktop ? "&" : "?"}text=${encodeURIComponent(text)}`;
}

/** Tela 9: passou de 24h, a Meta não aceita texto livre; a conversa continua no app do estabelecimento. */
export function AppHandoff({
  firstName,
  text,
  onText,
  handoff,
}: {
  firstName: string;
  text: string;
  onText: (text: string) => void;
  handoff: Handoff;
}) {
  const desktop = useIsWide();
  return (
    <div className="mx-3 mt-2 mb-[max(env(safe-area-inset-bottom),12px)] grid gap-2.5 rounded-2xl bg-surface p-4 shadow-sm">
      <div>
        <p className="font-bold">Envie esta pelo app do WhatsApp</p>
        <p className="text-sm font-semibold text-muted">
          {handoff.everWrote
            ? `Faz mais de 24h que ${firstName} não escreve, e a Meta só deixa continuar por lá.`
            : `${firstName} ainda não escreveu para o estabelecimento, e a Meta só deixa começar pelo app.`}
        </p>
      </div>
      <textarea
        value={text}
        onChange={(e) => onText(e.target.value)}
        rows={3}
        maxLength={MAX_MESSAGE}
        aria-label={`Mensagem para ${firstName}`}
        placeholder="Mensagem"
        className="max-h-[164px] min-h-11 resize-none rounded-2xl bg-bg px-4 py-2.5 text-base leading-6 focus:outline-none focus-visible:outline-2 focus-visible:outline-primary"
      />
      {/* O Bubbly não grava nada aqui (a dona pode desistir): a mensagem aparece quando o eco chegar */}
      <a
        href={handoffUrl(handoff.phoneDigits, text, desktop)}
        target="_blank"
        rel="noopener noreferrer"
        className="flex min-h-13 items-center justify-center rounded-full bg-chat-send px-5 font-bold text-white"
      >
        {desktop ? "Abrir no WhatsApp Web" : "Abrir no WhatsApp"}
      </a>
    </div>
  );
}
