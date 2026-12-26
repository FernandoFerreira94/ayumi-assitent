"use client";

import { useRouter } from "next/navigation";
import { useGlass } from "@/features/glass/useGlass";
import { CampoDia } from "@/components/ui/CampoDia";
import { Botao } from "@/components/ui/Botao";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { PAYOUT_LABEL, type Payout } from "@/features/team/payout";
import { todayStr } from "@/lib/dates";
import { messageFor } from "@/lib/errors";
import { markPaid, undoPaid } from "../actions";
import { METHOD_LABEL, dm, money, type PayMethod } from "../format";
import type { ClosingLine } from "../queries";
import { shrinkImage } from "../receipt-image";
import { FIELD, LABEL, PayrollSheet } from "./PayrollSheet";

const seg =
  "flex min-h-12 items-center justify-center rounded-2xl border border-line bg-surface px-2 text-sm font-bold text-muted aria-pressed:border-primary aria-pressed:bg-soft aria-pressed:text-primary-text";

/** "Pagar Carla · R$ 1.617" (a pagar) ou "Receber de Lu · R$ 900" (aluguel). */
export const payTitle = (l: Pick<ClosingLine, "name" | "totalCents" | "direction">) =>
  `${l.direction === "pay" ? "Pagar" : "Receber de"} ${l.name} · ${money(l.totalCents)}`;

/**
 * Registrar o pagamento (prancha 2a): forma (já com a que a profissional prefere), data, comprovante opcional e
 * observação. Linha paga no mesmo dia mostra "Desfazer pagamento" (com motivo); depois disso só o resumo.
 */
export function PaySheet({
  line,
  payout,
  open,
  onOpenChange,
  today,
  reciboHref,
}: {
  line: ClosingLine | null;
  payout: Payout | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  today: string;
  /** Recibo para impressão da linha paga */
  reciboHref?: string;
}) {
  return (
    <PayrollSheet
      open={open && line != null}
      onOpenChange={onOpenChange}
      title={line ? payTitle(line) : "Pagamento"}
      description={line?.status === "paid" ? "Pagamento registrado." : "Registre como foi o pagamento."}
    >
      {line ? (
        // key: outra linha começa o formulário do zero
        line.status === "paid" ? (
          <PaidSummary key={line.id} line={line} today={today} reciboHref={reciboHref} onDone={() => onOpenChange(false)} />
        ) : (
          <PayForm key={line.id} line={line} payout={payout} today={today} onDone={() => onOpenChange(false)} />
        )
      ) : null}
    </PayrollSheet>
  );
}

function PayForm({
  line,
  payout,
  today,
  onDone,
}: {
  line: ClosingLine;
  payout: Payout | undefined;
  today: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [method, setMethod] = useState<PayMethod>(payout?.method ?? "pix");
  const glass = useGlass();
  // Em vidro o dia abre um calendário: dentro de um <label>, tocar nele reabriria o campo
  const Rotulo = glass ? "div" : "label";
  const [date, setDate] = useState(today);
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const fd = new FormData();
    fd.set("method", method);
    fd.set("date", date);
    if (note.trim()) fd.set("note", note.trim());
    if (file) {
      const blob = await shrinkImage(file);
      fd.set("receipt", new File([blob], "comprovante", { type: blob.type || file.type }));
    }
    const res = await markPaid(line.id, fd).catch(() => null);
    setBusy(false);
    if (!res) return notify.error("NETWORK");
    if (res.ok) {
      notify.success("Pagamento registrado");
      onDone();
      return router.refresh();
    }
    if (res.code === "RECEIPT_INVALID") {
      // O pagamento pode ser salvo sem o comprovante: tira o arquivo e deixa a pessoa decidir
      setFile(null);
      setFileError(true);
      return;
    }
    notify.error(res.code);
    if (res.code === "ALREADY_PAID") {
      onDone();
      router.refresh();
    }
  }

  return (
    <form onSubmit={submit} className="grid content-start gap-3">
      <div role="group" aria-label="Como pagou" className="grid gap-1.5">
        <span className={LABEL}>{line.direction === "pay" ? "Como pagou" : "Como recebeu"}</span>
        <div className="grid grid-cols-4 gap-2">
          {(Object.keys(METHOD_LABEL) as PayMethod[]).map((m) => (
            <button key={m} type="button" aria-pressed={method === m} onClick={() => setMethod(m)} className={seg}>
              {m === "transfer" ? "Transf." : METHOD_LABEL[m]}
            </button>
          ))}
        </div>
        {payout ? (
          <p className="text-sm font-semibold text-muted">
            Prefere: {PAYOUT_LABEL[payout.method]}
            {payout.details ? ` · ${payout.details}` : ""}
          </p>
        ) : null}
      </div>
      <Rotulo className={LABEL}>
        Data
        <CampoDia ariaLabel="Data" value={date} max={today} required onChange={setDate} className={FIELD} />
      </Rotulo>
      <div className="grid gap-1.5">
        <label className={LABEL} htmlFor="comprovante">
          Comprovante (opcional)
        </label>
        <input
          id="comprovante"
          type="file"
          accept="image/*"
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? null);
            setFileError(false);
          }}
          className="min-h-12 w-full rounded-2xl border-[1.5px] border-dashed border-primary/40 px-3 py-2 text-base font-semibold text-primary-text"
        />
        <p className="text-xs font-semibold text-muted">Foto ou print. Fica guardado por 5 anos.</p>
        {fileError ? (
          <p role="alert" className="text-sm font-semibold text-fail">
            {messageFor("RECEIPT_INVALID")} Você pode confirmar sem o comprovante.
          </p>
        ) : null}
      </div>
      <label className={LABEL}>
        Observação
        <input
          value={note}
          maxLength={200}
          placeholder="Ex.: pago no caixa"
          onChange={(e) => setNote(e.target.value)}
          className={FIELD}
        />
      </label>
      <Botao
        type="submit"
        disabled={busy}
        className="btn-tint mt-1 min-h-12 w-full rounded-full font-bold disabled:opacity-60"
      >
        {line.direction === "pay" ? "Confirmar pagamento" : "Confirmar recebimento"}
      </Botao>
      <p className="text-center text-xs font-semibold text-muted">
        Quem tem acesso ao app recebe um aviso e vê o recibo.
      </p>
    </form>
  );
}

function PaidSummary({
  line,
  today,
  reciboHref,
  onDone,
}: {
  line: ClosingLine;
  today: string;
  reciboHref?: string;
  onDone: () => void;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const paidDay = line.paidAt ? todayStr(new Date(line.paidAt)) : null;
  const canUndo = paidDay === today;

  async function undo(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !reason.trim()) return;
    setBusy(true);
    const res = await undoPaid(line.id, reason.trim()).catch(() => null);
    setBusy(false);
    if (!res) return notify.error("NETWORK");
    if (!res.ok) return notify.error(res.code);
    notify.success("Pagamento desfeito");
    onDone();
    router.refresh();
  }

  return (
    <div className="grid gap-3">
      <p className="font-semibold">
        {METHOD_LABEL[(line.paidMethod ?? "other") as PayMethod]}
        {paidDay ? ` em ${dm(paidDay)}` : ""}
        {line.receiptId ? " · com comprovante" : ""}
      </p>
      {line.note ? <p className="text-sm font-semibold text-muted">{line.note}</p> : null}
      {line.receiptId ? (
        <Botao como="a"
          href={`/api/payroll/receipts/${line.receiptId}`}
          target="_blank"
          rel="noopener"
          className="btn-glass flex min-h-12 items-center justify-center rounded-full font-bold"
        >
          Ver comprovante
        </Botao>
      ) : null}
      {reciboHref ? (
        <Botao como="a"
          href={reciboHref}
          target="_blank"
          rel="noopener"
          className="btn-glass flex min-h-12 items-center justify-center rounded-full font-bold"
        >
          Recibo
        </Botao>
      ) : null}
      {canUndo ? (
        <form onSubmit={undo} className="grid gap-2 border-t border-line pt-3">
          <label className={LABEL}>
            Motivo para desfazer
            <input value={reason} maxLength={180} onChange={(e) => setReason(e.target.value)} className={FIELD} />
          </label>
          <Botao
            type="submit"
            disabled={busy || !reason.trim()}
            className="btn-glass min-h-12 w-full rounded-full font-bold disabled:opacity-60"
          >
            Desfazer pagamento
          </Botao>
          <p className="text-xs font-semibold text-muted">Só dá para desfazer no mesmo dia.</p>
        </form>
      ) : null}
    </div>
  );
}
