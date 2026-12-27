"use client";

import { useBond } from "@/components/brand/bond-store";
import { useMascotKind } from "@/components/brand/useMascotKind";
import { speak } from "@/components/brand/voice";
import { MascotProgress, type Step } from "@/components/feedback/MascotProgress";
import { Botao, BotaoLink } from "@/components/ui/Botao";
import { ResultBubble } from "@/components/feedback/ResultBubble";
import { messageFor, type ErrorCode } from "@/lib/errors";

export type { Step };

export type Booking = {
  steps: Step[];
  /** Passou de alguns segundos sem resposta: o texto avisa que a conexão está lenta. */
  slow: boolean;
  who: string;
  service: string;
  result:
    | null
    | { kind: "ok"; id: string }
    /** Salvou, mas o lembrete não vai sair: "off" = WhatsApp desconectado, "unavailable" = não deu para conferir. */
    | { kind: "warn"; id: string; reason: "off" | "unavailable" }
    | { kind: "error"; code: ErrorCode | "TIMEOUT" };
};

const STEPS = ["Conferindo se o horário está livre", "Salvando na agenda", "Programando o lembrete no WhatsApp"];
// Cores do mascote escolhido (mascot-themes.css), com a Bolha de reserva

/** A Bolha por cima de tudo: concentrada anotando enquanto agenda, depois o resultado. */
export function BookingOverlay({
  booking,
  glass = false,
  onDone,
  onRetry,
  onPickAnother,
  onClose,
}: {
  booking: Booking;
  /** O botão principal é o de vidro, no rodapé de quem abriu: aqui ficam só o aviso e a saída secundária. */
  glass?: boolean;
  /** Agendamento salvo: fecha a folha e pisca o horário na agenda. */
  onDone: (id: string) => void;
  onRetry: () => void;
  /** Horário ocupado: volta para a folha preenchida, com o campo de horário marcado. */
  onPickAnother: () => void;
  onClose: () => void;
}) {
  const { result, steps } = booking;
  const kind = useMascotKind();
  const { level } = useBond();
  return (
    <div
      // No resultado com aviso são dois botões: o respiro é curto para caber num iPhone sem rolar
      className={`flex ${glass ? "min-h-0 flex-1 overflow-y-auto" : "min-h-full"} flex-col items-center gap-2.5 px-6 pb-[max(env(safe-area-inset-bottom),24px)] text-center ${
        result ? "justify-start pt-6" : "justify-center pt-10"
      }`}
    >
      <MascotProgress
        visual={result ? <ResultBubble kind={result.kind} /> : undefined}
        title={title(booking, speak(kind, level, "agendou"))}
        text={
          result?.kind === "error"
            ? ""
            : result
              ? booking.who
              : booking.slow
                ? "A conexão está lenta, mas sigo tentando."
                : "O Bubbly está cuidando de tudo."
        }
        steps={STEPS.map((label, i) => ({ label, state: steps[i] }))}
      />

      {result ? (
        <div className="booking-res mt-1.5 grid w-full max-w-76 gap-2.5">
          {result.kind === "ok" ? (
            <>
              <div className="glass grid gap-0.5 rounded-2xl px-4 py-3 text-left text-sm">
                <b className="text-[15px]">{booking.service}</b>
                <span className="font-semibold text-muted">Lembrete programado no WhatsApp.</span>
              </div>
              {glass ? null : (
                <Botao
                  type="button"
                  autoFocus
                  onClick={() => onDone(result.id)}
                  className="btn-tint min-h-13 rounded-full px-5 font-bold"
                >
                  Ver na agenda
                </Botao>
              )}
            </>
          ) : result.kind === "warn" ? (
            <>
              <p className="rounded-2xl bg-wait-bg px-4 py-3 text-left text-sm font-semibold text-wait">
                {result.reason === "off"
                  ? "O WhatsApp está desconectado, então o lembrete não vai sair. O horário já está na agenda."
                  : "Não deu para conferir o WhatsApp agora, então o lembrete pode não sair. O horário já está na agenda."}
              </p>
              <BotaoLink
                href="/ajustes/whatsapp"
                autoFocus={!glass}
                onClick={() => onDone(result.id)}
                className={`${glass ? "vidro vidro-claro" : "btn-tint"} flex min-h-13 items-center justify-center rounded-full px-5 font-bold`}
              >
                Reconectar WhatsApp
              </BotaoLink>
              {glass ? null : (
                <Botao
                  type="button"
                  onClick={() => onDone(result.id)}
                  className="btn-glass min-h-12 rounded-full px-5 font-bold"
                >
                  Fechar
                </Botao>
              )}
            </>
          ) : (
            <>
              <p className="rounded-2xl bg-fail-bg px-4 py-3 text-left text-sm font-semibold text-fail">
                {failText(result.code)}
              </p>
              {glass ? null : (
                <Botao
                  type="button"
                  autoFocus
                  onClick={result.code === "SLOT_TAKEN" ? onPickAnother : onRetry}
                  className="btn-tint min-h-13 rounded-full px-5 font-bold"
                >
                  {result.code === "SLOT_TAKEN" ? "Escolher outro horário" : "Tentar de novo"}
                </Botao>
              )}
              <Botao
                type="button"
                onClick={onClose}
                className={`${glass ? "text-primary-text" : "btn-glass"} min-h-12 rounded-full px-5 font-bold`}
              >
                Fechar
              </Botao>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Só o sucesso ganha a voz do mascote: aviso e erro ficam no texto de sempre. */
function title({ result }: Booking, voiced: string | null) {
  if (!result) return "Agendando…";
  if (result.kind === "ok") return voiced ?? "Agendado!";
  if (result.kind === "warn") return "Agendado, sem lembrete";
  return "Não deu para agendar";
}

function failText(code: ErrorCode | "TIMEOUT") {
  // Passou do prazo sem resposta: pode ter salvo, então pede para conferir antes de repetir
  if (code === "TIMEOUT") return "O servidor demorou demais para responder. Confira a agenda antes de tentar de novo.";
  return messageFor(code);
}
