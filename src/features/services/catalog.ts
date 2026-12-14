/** Regras puras do catálogo de serviços, usadas pela tela e pelas ações. */

/** Cores do bloco no calendário. Os valores moram em globals.css (`--svc-<cor>`, `-soft`, `-ink`). */
export const SERVICE_COLORS = {
  lav: "Lavanda",
  rosa: "Rosa",
  mel: "Mel",
  verde: "Verde",
  lilas: "Lilás",
  azul: "Azul",
} as const;
export type ServiceColor = keyof typeof SERVICE_COLORS;

/** A cor de profissional é texto livre no banco: só um token conhecido vira `var(--svc-…)`. */
export const isServiceColor = (c: string | null | undefined): c is ServiceColor => c != null && c in SERVICE_COLORS;

/** Intervalo depois do serviço, para limpar e preparar. */
export const BUFFER_OPTIONS = [0, 10, 15, 30] as const;

/** Atalhos do "Retorno sugerido"; qualquer valor de 1 a 365 vale pelo "Outro". */
export const RETURN_OPTIONS = [7, 15, 21, 30, 45, 60] as const;
export const RETURN_MAX_DAYS = 365;

export type CatalogService = {
  id: string;
  name: string;
  durationMin: number;
  priceCents: number;
  priceFrom: boolean;
  bufferMin: number;
  color: string;
  notes: string | null;
  bookable: boolean;
  showInSlots: boolean;
  /** retorno aproximado em dias; null = sem retorno */
  returnDays: number | null;
  assignAll?: boolean;
  /** serviço próprio de quem aluga o espaço; null = do estabelecimento */
  ownerProfessionalId?: string | null;
  /** atendimentos marcados daqui para frente (avisados ao excluir) */
  upcoming: number;
  /** concluídos no mês atual e o valor que trouxeram (colunas do desktop) */
  month?: { count: number; cents: number };
};

/** Busca e nome repetido ignoram acento e maiúscula. */
export const normalizeName = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();

export const formatDuration = (min: number) =>
  min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${min % 60 ? String(min % 60).padStart(2, "0") : ""}`;

/** "R$ 40 a R$ 55" quando varia entre quem faz; um valor só quando não varia. */
export const formatRange = (min: number, max: number, format: (n: number) => string) =>
  min === max ? format(min) : `${format(min)} a ${format(max)}`;

/** Nome já usado por outro serviço (sem diferenciar maiúsculas e acentos), fora o próprio serviço. */
export const nameTaken = (list: Pick<CatalogService, "id" | "name">[], name: string, exceptId?: string) =>
  list.some((s) => s.id !== exceptId && normalizeName(s.name) === normalizeName(name));

/** Filtra pela busca (sem diferenciar maiúsculas e acentos); a lista já vem na ordem salva. */
export const filterServices = <T extends Pick<CatalogService, "name">>(services: T[], query: string) => {
  const q = normalizeName(query);
  return q ? services.filter((s) => normalizeName(s.name).includes(q)) : services;
};

/** Move `id` para a posição de `overId` dentro da lista inteira (a ordem é a mesma do novo agendamento). */
export function moveService<T extends { id: string }>(list: T[], id: string, overId: string): T[] {
  const from = list.findIndex((s) => s.id === id);
  const to = list.findIndex((s) => s.id === overId);
  if (from < 0 || to < 0 || from === to) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** Média dos ativos (não pausados), em centavos. */
export const averagePrice = (services: Pick<CatalogService, "priceCents" | "bookable">[]) => {
  const on = services.filter((s) => s.bookable);
  return on.length ? Math.round(on.reduce((sum, s) => sum + s.priceCents, 0) / on.length) : 0;
};
