/**
 * Regras puras da reserva: o horário fica "reservado" enquanto há sinal/pagamento pedido e ainda não pago.
 * Sem banco nem relógio próprio: quem chama passa `now`.
 */

type ReservationInput = {
  status: string;
  startsAt: Date;
  depositRequestedCents: number | null;
  paidCents: number;
};

/** Reservado = pendente, com valor pedido, ainda não pago e no futuro. */
export function isReserved(a: ReservationInput, now: Date): boolean {
  const requested = a.depositRequestedCents ?? 0;
  return a.status === "pending_confirmation" && requested > 0 && a.paidCents < requested && a.startsAt > now;
}

/**
 * Sinal em aberto: pedido, ainda não pago e horário futuro, pendente OU já confirmado. Diferente de `isReserved`, não
 * segura o horário: serve a quem manda a cobrança de um sinal pedido depois que o horário já estava confirmado.
 */
export function isDepositOpen(a: ReservationInput, now: Date): boolean {
  const requested = a.depositRequestedCents ?? 0;
  return (
    (a.status === "pending_confirmation" || a.status === "confirmed") &&
    requested > 0 &&
    a.paidCents < requested &&
    a.startsAt > now
  );
}

/** Pedido ≥ valor do atendimento = a cliente paga tudo, não só um sinal. */
export function isFullRequest(requestedCents: number | null | undefined, priceCents: number): boolean {
  return requestedCents != null && requestedCents > 0 && requestedCents >= priceCents;
}

/** Palavra certa para os textos: "sinal" quando é parte, "pagamento" quando é o valor todo. */
export function depositWord(full: boolean): { noun: "sinal" | "pagamento"; Noun: "Sinal" | "Pagamento" } {
  return full ? { noun: "pagamento", Noun: "Pagamento" } : { noun: "sinal", Noun: "Sinal" };
}
