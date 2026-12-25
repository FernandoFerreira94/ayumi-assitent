"use client";

import { useState } from "react";
import { notify } from "./toast";

/** Quanto tempo o "salvo" fica no botão antes de a folha fechar. */
const MOSTRA_MS = 1100;

/** Ligação entre o formulário e o botão de vidro que espera o resultado. */
export type Salvar = {
  /** O botão começou a girar: `pronto` é chamado se o cadastro der certo. */
  arma: (pronto: () => void) => void;
  /** Solta o botão; devolve se ele ainda esperava (não deu certo). */
  solta: () => boolean;
};

function cria() {
  let espera: (() => void) | null = null;
  const salvar: Salvar = {
    arma: (pronto) => {
      espera = pronto;
    },
    solta: () => {
      const esperava = espera !== null;
      espera = null;
      return esperava;
    },
  };
  return {
    salvar,
    salvo: async (titulo: string, detalhe?: string) => {
      const pronto = espera;
      if (!pronto) {
        if (detalhe) notify.success(titulo, detalhe);
        else notify.success(titulo);
        return;
      }
      espera = null;
      pronto();
      await new Promise((r) => setTimeout(r, MOSTRA_MS));
    },
  };
}

/**
 * Fim de um cadastro que deu certo. `await salvo("Cliente cadastrado")` antes de fechar a folha: com o botão de vidro
 * (`SaveButton`), o próprio botão mostra e a espera é curta; sem ele, sai o aviso do topo na hora. Erro segue no aviso.
 */
export function useSalvo() {
  return useState(cria)[0];
}
