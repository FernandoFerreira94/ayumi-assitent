/**
 * Texto de apoio do aviso "link enviado". Modo Pix (sem cobrança no Mercado Pago) não tem prazo: devolve vazio e o
 * aviso fica só com o título, sem "Vale até ." quebrado.
 */
export function linkResentToast(expiresLabel: string, opts: { replacesOld?: boolean } = {}): string | undefined {
  if (!expiresLabel) return undefined;
  return `Vale até ${expiresLabel}.${opts.replacesOld ? " O anterior não abre mais." : ""}`;
}
