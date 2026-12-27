"use client";

import { useEffect } from "react";
import { touchMascotBond } from "@/features/salon/mascot-actions";
import type { Bond } from "@/features/salon/mascot-bond";
import { todayStr } from "@/lib/dates";
import { setBond } from "./bond-store";

/**
 * Conta o dia de uso ao abrir o app e ao voltar para ele em outro dia (o app fica aberto sem recarregar).
 * Falhou ou sem internet: fica o último nível conhecido, sem aviso.
 */
export function BondSync({ initial }: { initial: Bond }) {
  const { days, formal } = initial;
  useEffect(() => setBond({ days, formal }), [days, formal]);
  useEffect(() => {
    let day = "";
    const touch = () => {
      if (document.visibilityState === "hidden" || day === todayStr()) return;
      const previous = day;
      day = todayStr();
      touchMascotBond().then(
        (res) => (res.ok ? setBond(res.data) : void (day = previous)),
        () => void (day = previous),
      );
    };
    touch();
    document.addEventListener("visibilitychange", touch);
    return () => document.removeEventListener("visibilitychange", touch);
  }, []);
  return null;
}
