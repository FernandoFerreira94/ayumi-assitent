/** Primeiro token do nome: como o app se dirige a uma pessoa. */
export function firstName(name: string | null | undefined): string {
  return name?.trim().split(/\s+/)[0] || "";
}
