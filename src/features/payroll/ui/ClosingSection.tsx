"use client";

import { useState } from "react";
import type { PayrollView } from "../load";
import type { ClosingLine } from "../queries";
import { ClosingCard } from "./ClosingCard";
import { PastClosings } from "./PastClosings";
import { PaySheet } from "./PaySheet";

/** Fechamento mais recente e anteriores, com a folha de pagamento (só a dona; a Gestão já filtra). */
export function ClosingSection({ payroll }: { payroll: PayrollView }) {
  const { closings, payouts, today } = payroll;
  const [lineId, setLineId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  if (closings.length === 0) return null;
  // A linha vem sempre da lista atual: depois de pagar, o refresh traz o status novo
  const line: ClosingLine | null = closings.flatMap((c) => c.lines).find((l) => l.id === lineId) ?? null;
  const show = (l: ClosingLine) => {
    setLineId(l.id);
    setOpen(true);
  };
  const [latest, ...past] = closings;
  return (
    <>
      <ClosingCard closing={latest!} payouts={payouts} today={today} onPay={show} />
      <PastClosings closings={past} payouts={payouts} today={today} onPay={show} />
      <PaySheet line={line} payout={line ? payouts[line.professionalId] : undefined} open={open} onOpenChange={setOpen} today={today} />
    </>
  );
}
