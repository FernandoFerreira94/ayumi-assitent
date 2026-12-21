"use client";

import { useState } from "react";
import { IconTile } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { maskMoney, parseMoney } from "@/lib/money";
import { validDepositCents } from "@/features/payments/deposit-request";
import { PixKeyLine } from "@/features/payments/ui/PixKeyLine";
import { SendButton, type SendState } from "./SendButton";

/**
 * "Pedir sinal" (21/12): horário sem sinal pedido e sem nada pago. Valor sugerido pela % do estabelecimento,
 * editável (máscara BR, de R$ 0,01 até o que a cliente deve). Quem envia é a folha (`onSend` com os centavos).
 */
export function RequestDepositItem({
  suggestedCents,
  maxCents,
  canSend,
  pixKey,
  blocked,
  state,
  onSend,
}: {
  suggestedCents: number;
  maxCents: number;
  /** Há como cobrar: chave Pix ou Mercado Pago ativo */
  canSend: boolean;
  pixKey: boolean;
  /** WhatsApp desconectado ou cliente com SAIR */
  blocked: boolean;
  state: SendState;
  onSend: (cents: number) => void;
}) {
  const [amount, setAmount] = useState(() => maskMoney(String(suggestedCents)));
  const cents = parseMoney(amount);
  const valid = validDepositCents(cents, maxCents);
  return (
    <section className="glass grid gap-2.5 rounded-2xl p-4" aria-labelledby="msg-deposit">
      <div className="flex items-center gap-3">
        <IconTile name="pix" tint="orange" />
        <div className="min-w-0">
          <h3 id="msg-deposit" className="text-base font-bold">
            Pedir sinal
          </h3>
          <p className="text-sm font-semibold text-muted">Garante o horário: vai o link ou a chave Pix para pagar.</p>
        </div>
      </div>
      <label className="grid gap-1">
        <span className="text-sm font-bold">Valor do sinal</span>
        <span className="flex min-h-12 items-center gap-2 rounded-xl bg-soft px-3">
          <span className="text-base font-bold text-muted">R$</span>
          <input
            aria-label="Valor do sinal"
            inputMode="numeric"
            value={amount}
            onChange={(e) => setAmount(maskMoney(e.target.value))}
            className="min-w-0 flex-1 bg-transparent text-base font-bold outline-none"
          />
        </span>
      </label>
      {amount && !valid ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          Use um valor de R$ 0,01 até {formatBRL(maxCents)}.
        </p>
      ) : null}
      <SendButton
        state={state}
        sent={false}
        disabled={blocked || !canSend || !valid || state === "sending"}
        onClick={() => valid && onSend(cents)}
      />
      <PixKeyLine has={pixKey} />
    </section>
  );
}
