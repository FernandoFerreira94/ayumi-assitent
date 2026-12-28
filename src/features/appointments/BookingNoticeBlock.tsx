"use client";

import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";

export type NoticeBlock =
  | { status: "loading" }
  | { status: "failed"; unsent: boolean; onRetry: () => void }
  | { status: "optedOut" }
  | {
      status: "ready";
      now: string | null;
      later: string[];
      /** Evento de fora: a caixa que manda avisar. */
      ask: { checked: boolean; onChange: (v: boolean) => void } | null;
      /** Só quando a mensagem de agendamento sai agora. */
      onPreview: (() => void) | null;
    };

/** A mensagem que vai sair, à vista no último passo. */
export function BookingNoticeBlock({ first, notice }: { first: string; notice: NoticeBlock }) {
  return (
    <div role="group" aria-label="Mensagem no WhatsApp" className="grid gap-2 rounded-2xl bg-soft px-4 py-3">
      {notice.status === "loading" ? (
        <p role="status" className="text-sm font-semibold text-muted">
          Conferindo o que sai no WhatsApp…
        </p>
      ) : notice.status === "optedOut" ? (
        <p className="flex items-start gap-2 text-base font-bold">
          <Icon name="chat" size={20} />
          {first} pediu para não receber mensagens. Nada é enviado.
        </p>
      ) : notice.status === "failed" ? (
        <>
          <p role="alert" className="text-sm font-semibold">
            Não deu para conferir o que sai no WhatsApp.
            {notice.unsent ? " Sem pedido de sinal, o aviso não será enviado." : null}
          </p>
          <Botao type="button" onClick={notice.onRetry} className="btn-glass min-h-11 rounded-full px-4 text-sm font-bold">
            Tentar de novo
          </Botao>
        </>
      ) : (
        <>
          <p className="flex items-start gap-2 text-base font-bold">
            <Icon name="chat" size={20} />
            {notice.now ? `${first} recebe agora no WhatsApp` : "Nenhuma mensagem é enviada agora."}
          </p>
          {[notice.now, ...notice.later].map((text) =>
            text ? (
              <p key={text} className="text-sm font-semibold text-muted">
                {text}
              </p>
            ) : null,
          )}
          {notice.ask ? (
            <>
              {notice.ask.checked ? null : (
                <p className="text-sm font-semibold text-muted">
                  Esse horário veio da sua agenda, então {first} já deve saber. O 1º aviso, que pede a confirmação, sai
                  sozinho no horário de sempre.
                </p>
              )}
              <label className="flex min-h-11 cursor-pointer items-center gap-3 text-base font-semibold">
                <input
                  type="checkbox"
                  checked={notice.ask.checked}
                  onChange={(e) => notice.ask!.onChange(e.target.checked)}
                  className="size-6 shrink-0 accent-[var(--primary)]"
                />
                Avisar {first} agora
              </label>
            </>
          ) : null}
          {notice.onPreview ? (
            <button type="button" onClick={notice.onPreview} className="min-h-11 text-sm font-bold text-primary-text">
              Ver mensagem
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
