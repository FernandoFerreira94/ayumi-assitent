import { Icon } from "@/components/ui/Icon";
import { Botao } from "@/components/ui/Botao";

export type SendState = "idle" | "sending" | "done" | "failed";

const base =
  "inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-4 text-base font-bold disabled:opacity-60";

/** Botão de envio da folha de mensagens: normal, enviando (spinner), enviada (check verde) ou falhou. */
export function SendButton({
  state,
  sent,
  disabled,
  onClick,
}: {
  state: SendState;
  sent: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  if (state === "sending")
    return (
      <Botao
        type="button"
        disabled
        aria-busy="true"
        className={`${base} ${sent ? "btn-glass" : "btn-tint"} !opacity-100`}
      >
        <span className="spin" aria-hidden />
        Enviando…
      </Botao>
    );
  if (state === "done")
    return (
      <button type="button" disabled className={`${base} bg-ok-bg text-ok !opacity-100`}>
        <svg
          className="send-check"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
        Mensagem enviada
      </button>
    );
  if (state === "failed")
    return (
      <button type="button" disabled className={`${base} bg-fail-bg text-fail !opacity-100`}>
        <Icon name="alert" size={18} />
        Não foi enviada
      </button>
    );
  return (
    <Botao type="button" disabled={disabled} onClick={onClick} className={`${base} ${sent ? "btn-glass" : "btn-tint"}`}>
      <Icon name={sent ? "refresh" : "message"} size={18} />
      {sent ? "Reenviar" : "Enviar agora"}
    </Botao>
  );
}

/** Texto do toast de sucesso; no reenvio diz "de novo". */
export function sentToast(
  which: "booking" | "confirm" | "deposit",
  resend: boolean,
  first: string,
  deposit: boolean,
): string {
  if (which === "deposit") return `Pedido de sinal enviado para ${first}`;
  if (which === "booking")
    return resend ? `Agendamento enviado de novo para ${first}` : `Mensagem de agendamento enviada para ${first}`;
  if (deposit)
    return resend ? `Cobrança do sinal enviada de novo para ${first}` : `Cobrança do sinal enviada para ${first}`;
  return resend ? `Mensagem enviada de novo para ${first}` : `Pedido de confirmação enviado para ${first}`;
}
