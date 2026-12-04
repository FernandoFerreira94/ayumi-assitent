"use client";

import { useEffect } from "react";

/** Abre a janela de impressão (Salvar como PDF) assim que a página monta; o botão serve para imprimir de novo. */
export function PrintOnMount() {
  useEffect(() => {
    window.print();
  }, []);
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="btn-tint flex min-h-11 items-center rounded-full px-5 font-bold print:hidden"
    >
      Imprimir ou salvar PDF
    </button>
  );
}
