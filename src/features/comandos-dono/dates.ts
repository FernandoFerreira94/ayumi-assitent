/** dd/mm/aaaa no fuso de São Paulo. */
export const formatDateBR = (d: Date): string =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
