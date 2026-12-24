/** Nome do mês em pt-BR ("janeiro"), a partir de YYYY-MM. */
export const monthName = (month: string) =>
  new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`));
