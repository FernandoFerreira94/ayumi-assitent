"use client";

import { useContext, useEffect } from "react";
import { RequestedLocale } from "./ClientMessages";
import { writeLangCookie } from "./cookie";
import { LANG_COOKIE, type Locale } from "./locales";

const FLAG = "bubbly:idioma-recarregado";

/**
 * Alinha o aparelho com o idioma salvo da pessoa (outro aparelho, ou cookie deixado por outra). Recarrega a página em
 * vez de `router.refresh()`: pedido no meio do carregamento, o refresh da Agenda nunca chegava a ser aplicado.
 * Uma vez por idioma em cada aba, para um cookie que não grava não virar laço.
 */
export function LocaleSync({ value }: { value: Locale }) {
  const current = useContext(RequestedLocale);
  useEffect(() => {
    if (!new RegExp(`(?:^|; )${LANG_COOKIE}=${value}(?:;|$)`).test(document.cookie)) writeLangCookie(value);
    try {
      if (current === value) return sessionStorage.removeItem(FLAG);
      if (sessionStorage.getItem(FLAG) === value) return;
      sessionStorage.setItem(FLAG, value);
    } catch {
      return; // Sem armazenamento: o idioma certo vem na próxima abertura
    }
    window.location.reload();
  }, [value, current]);
  return null;
}
