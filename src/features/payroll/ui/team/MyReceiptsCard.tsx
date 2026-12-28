"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { maskPixKey } from "@/features/payments/payout";
import { saveMyPix } from "@/features/team/actions";
import { PIX_KEY_MAX } from "@/features/team/payout";
import { rentPixCode } from "../../actions";
import { money } from "../../format";
import type { MyReceipts } from "../../queries";
import { FIELD, LABEL, PayrollSheet } from "../PayrollSheet";

const primary = "btn-tint min-h-12 w-full rounded-full font-bold disabled:opacity-60";
const row = "flex min-h-16 w-full items-center gap-3 py-2 text-left";
const RENT_EVERY = { day: "por dia", week: "por semana", month: "por mês" } as const;

/** "Meus recebimentos" de quem aluga: o que caiu para ela, o Pix dela para o sinal e o aluguel ao salão. */
export function MyReceiptsCard({ receipts }: { receipts: MyReceipts }) {
  const [editing, setEditing] = useState(false);
  const { pixKey, due, rentCents, rentPeriod } = receipts;

  return (
    <section aria-labelledby="meus-recebimentos" className="grid gap-2">
      <h2 id="meus-recebimentos" className="px-1 text-base font-bold">
        Meus recebimentos
      </h2>
      <div className="glass rounded-[1.75rem] px-5 py-4">
        <p className="text-xs font-bold uppercase tracking-wide text-muted">Recebido de clientes · {receipts.month}</p>
        <p className="text-4xl font-bold tabular-nums text-ok">{money(receipts.receivedCents)}</p>
        <p className="text-sm font-semibold text-muted">Só você vê</p>
      </div>
      <div className="glass divide-y divide-line rounded-[1.75rem] px-5">
        <button data-ajuda="" type="button" onClick={() => setEditing(true)} className={row}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ok-bg text-ok">
            <Icon name="pix" size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block">Seu Pix para o sinal</b>
            <span className="block break-words text-sm font-semibold text-muted">
              {pixKey ? maskPixKey(pixKey) : "Ainda não cadastrado"}
            </span>
          </span>
          <Icon name="arrowRight" size={18} className="shrink-0 text-muted" />
        </button>
        <div className={row}>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-wait-bg text-wait">
            <Icon name="home" size={20} />
          </span>
          <span className="min-w-0 flex-1">
            <b className="block">Aluguel ao salão</b>
            <span className="block text-sm font-semibold text-muted">
              {due.length
                ? due.map((l) => `${money(l.cents)} · ${l.periodLabel}`).join(", ")
                : rentCents && rentPeriod
                  ? `${money(rentCents)} ${RENT_EVERY[rentPeriod]}`
                  : "Valor ainda não definido"}
            </span>
          </span>
          {due.length ? (
            <span className="shrink-0 rounded-full bg-wait-bg px-2.5 py-1 text-xs font-bold text-wait">A pagar</span>
          ) : null}
        </div>
      </div>
      {due.map((l) => (
        <RentPix key={l.lineId} lineId={l.lineId} cents={l.cents} />
      ))}
      <PayrollSheet
        open={editing}
        onOpenChange={setEditing}
        title="Seu Pix para o sinal"
        description="O sinal e o link dos seus atendimentos saem com esta chave."
      >
        <PixForm current={pixKey} onSaved={() => setEditing(false)} />
      </PayrollSheet>
    </section>
  );
}

/** O código vem do servidor antes do toque: o iPhone só deixa copiar dentro do próprio toque. */
function RentPix({ lineId, cents }: { lineId: string; cents: number }) {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    rentPixCode(lineId)
      .catch(() => null)
      .then((res) => {
        if (!alive) return;
        if (res?.ok) return setCode(res.data.code);
        setError(
          res?.code === "VALIDATION"
            ? "O salão ainda não cadastrou a chave Pix. Combine o pagamento direto."
            : "Não deu para gerar o Pix agora.",
        );
      });
    return () => {
      alive = false;
    };
  }, [lineId, attempt]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code!);
      notify.success("Pix copiado");
    } catch {
      setShowCode(true);
      notify.error("CLIPBOARD");
    }
  }

  if (error)
    return (
      <div role="alert" className="grid gap-2 text-center text-sm font-semibold text-fail">
        {error}
        <Botao
          type="button"
          className="btn-glass min-h-12 w-full rounded-full font-bold text-fg"
          onClick={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        >
          Tentar de novo
        </Botao>
      </div>
    );
  return (
    <>
      <Botao type="button" disabled={!code} onClick={copy} className={primary}>
        {code ? `Copiar Pix do salão (${money(cents)})` : "Gerando o Pix…"}
      </Botao>
      {showCode && code ? <p className="break-all rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">{code}</p> : null}
    </>
  );
}

function PixForm({ current, onSaved }: { current: string | null; onSaved: () => void }) {
  const router = useRouter();
  const [key, setKey] = useState(current ?? "");
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  // O estado só muda no próximo render: o segundo toque imediato é barrado aqui
  const sending = useRef(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    const res = await saveMyPix(key).catch(() => null);
    sending.current = false;
    setBusy(false);
    if (!res) return void notify.error("NETWORK");
    if (!res.ok) return res.code === "VALIDATION" ? setError(true) : void notify.error(res.code);
    notify.success("Pix salvo");
    onSaved();
    router.refresh();
  }

  return (
    <form onSubmit={save} className="grid gap-3">
      <label className={LABEL}>
        Chave Pix
        <input
          value={key}
          onChange={(e) => {
            setKey(e.target.value);
            setError(false);
          }}
          maxLength={PIX_KEY_MAX}
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          className={`${FIELD} normal-case tracking-normal`}
        />
      </label>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-fail">
          Informe um CPF, CNPJ, e-mail, celular com DDD ou chave aleatória.
        </p>
      ) : null}
      <Botao type="submit" disabled={busy} className={primary}>
        {busy ? "Salvando…" : "Salvar"}
      </Botao>
    </form>
  );
}
