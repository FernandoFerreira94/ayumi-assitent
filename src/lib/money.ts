// Limite do schema de serviço (< R$ 100.000): a máscara nunca mostra um valor que o servidor recusaria.
const MAX_CENTS = 9_999_999;
const fmt = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Máscara de reais que enche pela direita, como no app do banco: "15000" vira "150,00". */
export function maskMoney(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 15);
  // Só zeros (ex.: apagou até "0,0") volta a vazio, senão o campo trava em "0,00"
  if (!digits || Number(digits) === 0) return "";
  return fmt.format(Math.min(Number(digits), MAX_CENTS) / 100);
}

const MONEY_TEXT = /^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/;

/** "1.234,56" ou "150" em centavos; null quando não é valor ou passa do limite da máscara. */
export function parseMoney(text: string): number | null {
  const t = text.trim();
  if (!MONEY_TEXT.test(t)) return null;
  const cents = Math.round(Number(t.replace(/\./g, "").replace(",", ".")) * 100);
  return cents <= MAX_CENTS ? cents : null;
}
