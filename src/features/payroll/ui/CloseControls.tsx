"use client";

import { useState } from "react";
import type { PayrollView } from "../load";
import { CloseBar } from "./CloseBar";
import { CloseSheet } from "./CloseSheet";

/** Barra "Fechar" e a folha de conferência. Sem barra enquanto o período não terminou. */
export function CloseControls({ open }: { open: PayrollView["open"] }) {
  const [sheet, setSheet] = useState(false);
  if (!open.closable) return null;
  return (
    <>
      <CloseBar label={open.label} endedDaysAgo={open.endedDaysAgo} onOpen={() => setSheet(true)} />
      <CloseSheet open={sheet} onOpenChange={setSheet} data={open} />
    </>
  );
}
