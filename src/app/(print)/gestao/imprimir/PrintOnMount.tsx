"use client";

import { useEffect, useRef } from "react";

/** Abre a janela de impressão (Salvar como PDF) assim que a página monta; o botão serve para imprimir de novo. */
export function PrintOnMount() {
  // O StrictMode de dev roda o efeito duas vezes; a ref sobrevive a isso e evita a segunda janela de impressão.
  const printed = useRef(false);
  useEffect(() => {
    if (printed.current) return;
    printed.current = true;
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
