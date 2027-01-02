"use client";

import { lazy, type ReactNode } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { Reserva } from "./Reserva";
import { useTranslations } from "next-intl";

const Stepper = lazy(() => import("./EtapasVidro"));

/**
 * Onde a pessoa está num fluxo de 2 a 5 passos com nome curto. Com a chave do vidro é o Liquid Stepper; sem ela,
 * `children`: os risquinhos que a tela já tinha. Quem avança é o botão do fluxo. `atual` = nº de nomes: tudo feito.
 */
export function Etapas({
  nomes,
  atual,
  label,
  className = "",
  children,
}: {
  nomes: readonly string[];
  atual: number;
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  const t = useTranslations("ui");
  if (!useGlass()) return children;
  return (
    <div className={`etapas-lugar ${className}`}>
      <Reserva fallback={null} failed={children}>
        <Stepper
          steps={nomes.map((n) => ({ label: n }))}
          current={atual}
          aria-label={label ?? t("etapas")}
          beadClassName="bg-primary text-on-primary"
          className="link-etapas etapas"
        />
      </Reserva>
    </div>
  );
}
