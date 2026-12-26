"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { addAdjustment } from "../actions";
import { parseMoneyInput } from "../format";
import { FIELD, LABEL } from "./PayrollSheet";

const seg =
  "flex min-h-12 items-center justify-center rounded-2xl border border-line bg-surface px-3 text-sm font-bold text-muted aria-pressed:border-primary aria-pressed:bg-soft aria-pressed:text-primary-text";

/**
 * Vale, desconto ou bônus de uma profissional para o próximo fechamento (prancha 1b "+ Ajuste"). Fica dentro da
 * folha do fechamento (troca o conteúdo), não numa segunda folha por cima.
 */
export function AdjustmentSheet({
  professionalId,
  name,
  onDone,
}: {
  professionalId: string;
  name: string;
  /** Voltar à conferência (salvou ou desistiu) */
  onDone: () => void;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<"bonus" | "discount">("discount");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"amount" | "reason" | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const cents = parseMoneyInput(amount);
    if (cents == null) return setError("amount");
    if (!reason.trim()) return setError("reason");
    setError(null);
    setBusy(true);
    const res = await addAdjustment(professionalId, kind === "bonus" ? cents : -cents, reason.trim()).catch(() => null);
    setBusy(false);
    if (!res) return notify.error("NETWORK");
    if (!res.ok) return notify.error(res.code);
    notify.success("Ajuste salvo");
    router.refresh();
    onDone();
  }

  return (
    <form onSubmit={save} className="grid content-start gap-3" aria-label={`Ajuste de ${name}`}>
      <p className="font-bold">Ajuste para {name}</p>
      <div role="group" aria-label="Tipo" className="grid grid-cols-2 gap-2">
        <button type="button" aria-pressed={kind === "discount"} onClick={() => setKind("discount")} className={seg}>
          Desconto ou vale
        </button>
        <button type="button" aria-pressed={kind === "bonus"} onClick={() => setKind("bonus")} className={seg}>
          Bônus
        </button>
      </div>
      <label className={LABEL}>
        Valor (R$)
        <input
          inputMode="decimal"
          autoComplete="off"
          placeholder="100,00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          aria-invalid={error === "amount" ? true : undefined}
          className={FIELD}
        />
      </label>
      {error === "amount" ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          Digite um valor maior que zero.
        </p>
      ) : null}
      <label className={LABEL}>
        Motivo
        <input
          maxLength={80}
          placeholder="Ex.: vale"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-invalid={error === "reason" ? true : undefined}
          className={FIELD}
        />
      </label>
      {error === "reason" ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          Escreva o motivo do ajuste.
        </p>
      ) : null}
      <div className="flex gap-2 pt-1">
        <Botao type="button" onClick={onDone} className="btn-glass min-h-12 flex-1 rounded-full font-bold">
          Voltar
        </Botao>
        <Botao
          type="submit"
          disabled={busy}
          className="btn-tint min-h-12 flex-[1.4] rounded-full font-bold disabled:opacity-60"
        >
          Salvar ajuste
        </Botao>
      </div>
    </form>
  );
}
