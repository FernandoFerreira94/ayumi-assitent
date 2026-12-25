/** Endereços que o app já usa ou pode vir a usar: nenhum estabelecimento pode ficar com eles. */
export const RESERVED_SLUGS: readonly string[] = [
  "admin", "api", "app", "ajuda", "bubbly", "c", "conta", "entrar", "login", "mapa", "offline", "p", "s",
  "suporte", "termos", "privacidade", "primeiro-acesso", "boas-vindas", "redefinir-senha", "www",
];

/** Mesma regra do CHECK da migration 0130: 3 a 30 caracteres, só a-z, 0-9 e hífen, sem hífen nas pontas nem duplo. */
const FORMAT = /^[a-z0-9](-?[a-z0-9]){2,29}$/;

/** Minúsculas, sem acento, espaço e símbolo viram um hífen só; hífen nas pontas some. */
export function normalizeSlug(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function slugProblem(slug: string): "formato" | "reservado" | null {
  if (!FORMAT.test(slug)) return "formato";
  return RESERVED_SLUGS.includes(slug) ? "reservado" : null;
}

/** Endereço sugerido pelo nome do estabelecimento (até 30, sem hífen no fim); null = curto ou reservado. */
export function suggestSlug(name: string): string | null {
  const slug = normalizeSlug(name).slice(0, 30).replace(/-+$/, "");
  return slugProblem(slug) ? null : slug;
}
