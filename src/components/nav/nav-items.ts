import { canOpenPath, canOpenPlans } from "@/features/team/access";
import type { Role } from "@/features/team/permissions";
import type { NAV_ICONS } from "./nav-icons";

export type NavIconKey = keyof typeof NAV_ICONS;
export type NavGroup = "inicio" | "agenda" | "negocio" | "conta";
export type NavItem = { href: string; label: string; icon: NavIconKey; group: NavGroup; hint: string };
/** Item já filtrado para o papel; `admin` marca a tela que só a dona abre num salão com equipe (selo "Admin"). */
export type NavEntry = NavItem & { admin?: true };
export type NavSection = { group: NavGroup; label: string; items: NavEntry[] };

/** Categorias do menu lateral e do menu do avatar, na ordem em que aparecem; o nome vira o título do grupo. */
export const NAV_GROUPS: readonly { id: NavGroup; label: string }[] = [
  { id: "inicio", label: "Início" },
  { id: "agenda", label: "Agenda" },
  { id: "negocio", label: "Gestão" },
  { id: "conta", label: "Conta" },
];

/**
 * Todas as telas do menu, na ordem das categorias (prancha gestão v2, tela 1: Ajustes = configurar, Gestão = acompanhar).
 * Pacotes (`/planos`) é o que a dona vende às clientes e fica em Gestão; Meu plano é a assinatura da Bubbly e fica na
 * Conta (prancha meu plano e pacotes, 16/12). Quem aparece para cada papel decide `navFor`.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  {
    href: "/agenda",
    label: "Painel",
    icon: "painel",
    group: "inicio",
    hint: "O dia de hoje num olhar: próximos clientes e resumo.",
  },
  {
    href: "/pendencias",
    label: "Pendências",
    icon: "pendencias",
    group: "inicio",
    hint: "O que espera uma resposta sua: confirmações e avisos.",
  },
  {
    href: "/calendario",
    label: "Calendário",
    icon: "calendario",
    group: "agenda",
    hint: "Sua agenda em visão de semana e de mês.",
  },
  {
    href: "/agendamentos",
    label: "Agendamentos",
    icon: "agendamentos",
    group: "agenda",
    hint: "Todos os horários marcados, com busca e filtros.",
  },
  {
    href: "/vagas",
    label: "Vagas",
    icon: "vagas",
    group: "agenda",
    hint: "Horários livres para encaixar clientes.",
  },
  {
    href: "/gestao",
    label: "Gestão",
    icon: "gestao",
    group: "negocio",
    hint: "Como a equipe vai: atendimentos e faturamento de cada profissional.",
  },
  {
    href: "/meus-numeros",
    label: "Meus números",
    icon: "meusNumeros",
    group: "negocio",
    hint: "Seus atendimentos e ganhos no período.",
  },
  {
    href: "/meus-servicos",
    label: "Meus serviços",
    icon: "servicos",
    group: "negocio",
    hint: "O que você faz, com o seu preço e tempo.",
  },
  {
    href: "/equipe",
    label: "Equipe",
    icon: "equipe",
    group: "negocio",
    hint: "Profissionais, acessos e horários de cada uma.",
  },
  {
    href: "/clientes",
    label: "Clientes",
    icon: "clientes",
    group: "negocio",
    hint: "Cadastro, histórico e contato de cada cliente.",
  },
  {
    href: "/meu-caixa",
    label: "Meu caixa",
    icon: "pagamentos",
    group: "negocio",
    hint: "O que você recebeu hoje no balcão.",
  },
  {
    href: "/servicos",
    label: "Serviços",
    icon: "servicos",
    group: "negocio",
    hint: "O que você oferece, com duração e preço.",
  },
  {
    href: "/planos",
    label: "Pacotes",
    icon: "planos",
    group: "negocio",
    hint: "Pacotes e promoções que você vende para as suas clientes.",
  },
  {
    href: "/produtos",
    label: "Produtos",
    icon: "produtos",
    group: "negocio",
    hint: "Produtos à venda e o estoque de cada um.",
  },
  {
    href: "/financeiro",
    label: "Financeiro",
    icon: "financeiro",
    group: "negocio",
    hint: "Entradas, saídas e o resultado do mês.",
  },
  {
    href: "/pagamentos",
    label: "Pagamentos",
    icon: "pagamentos",
    group: "negocio",
    hint: "Cobranças recebidas e a receber.",
  },
  {
    href: "/ajustes",
    label: "Ajustes",
    icon: "ajustes",
    group: "conta",
    hint: "Seu perfil, horários, conexões e preferências.",
  },
  {
    href: "/ajustes/plano",
    label: "Meu plano",
    icon: "meuPlano",
    group: "conta",
    hint: "O plano que você assina na Bubbly.",
  },
];

/** A conversa com a Bubbly: só nas contas com a casca do Duet (`duet` em `getMenuData`). */
const CONVERSA_NAV_ITEM: NavItem = {
  href: "/conversa",
  label: "Conversa",
  icon: "conversa",
  group: "inicio",
  hint: "Peça para a Bubbly: agenda, horários livres, clientes e despesas.",
};

/**
 * Telas que só a dona abre (nem a gerente, o papel com mais acesso depois dela): com equipe, o selo "Admin" avisa
 * que as outras não as veem. Vem do `canOpenPath` para não divergir de quem as páginas barram.
 */
const ownerOnly = (href: string) => !canOpenPath("admin", href) && canOpenPath("owner", href);

/** Gestão compara a equipe: com uma profissional só não há o que comparar. */
const MIN_TEAM = 2;

function visible(role: Role, activePros: number, href: string, ownsOffers: boolean): boolean {
  if (href === "/planos") return canOpenPlans(role, ownsOffers);
  if (href === "/meus-numeros") return role === "professional";
  if (href === "/meu-caixa") return role === "reception";
  // Recepção consulta serviços ao agendar, mas o menu dela é só o do balcão
  if (href === "/servicos" && role === "reception") return false;
  if (href === "/gestao") return role !== "professional" && activePros >= MIN_TEAM && canOpenPath(role, href);
  return canOpenPath(role, href);
}

/**
 * Menu por intenção para o papel e o tamanho da equipe agora (`activePros` = profissionais ativas; desativar a 2ª tira
 * Gestão e o selo, não é o plano do salão que decide). `ownsOffers` = a profissional tem a chave de criar pacotes e
 * promoções (só ela muda o menu dela). Grupo vazio não aparece; o da profissional chama "Meu trabalho".
 * `conversa` = a conta tem a conversa com a Bubbly.
 * Esconder aqui é conforto: quem barra é o `canOpenPath` nas páginas.
 */
export function navFor(role: Role, activePros: number, ownsOffers = false, conversa = false): NavSection[] {
  const team = activePros >= MIN_TEAM;
  return NAV_GROUPS.map((g) => ({
    group: g.id,
    label:
      g.id === "negocio" && role === "professional"
        ? "Meu trabalho"
        : g.id === "negocio" && role === "reception"
          ? "Balcão"
          : g.label,
    items: [...(conversa ? [CONVERSA_NAV_ITEM] : []), ...NAV_ITEMS].filter((i) => i.group === g.id && visible(role, activePros, i.href, ownsOffers)).map((i) =>
      role === "owner" && team && ownerOnly(i.href) ? { ...i, admin: true as const } : i,
    ),
  })).filter((g) => g.items.length > 0);
}

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/**
 * A tela atual é a do item ou uma filha dela (/clientes/123 acende Clientes). Filha que tem item próprio no menu
 * acende só o dela: em /ajustes/plano acende Meu plano, não Ajustes.
 */
export const isNavActive = (pathname: string, href: string) =>
  under(pathname, href) &&
  !NAV_ITEMS.some((i) => i.href.length > href.length && under(i.href, href) && under(pathname, i.href));

/** Ajuda no menu do celular (grupo Conta). No menu lateral ela mora no cartão do avatar. */
export const HELP_NAV_ITEM = { href: "/ajustes/suporte", label: "Ajuda e suporte", icon: "ajuda", group: "conta" } as const;

/**
 * Atalho do painel do dono (no fim da categoria Conta): só aparece quando o servidor diz `isAdmin` (lista ADMIN_USER_IDS, nunca enviada ao
 * cliente). Esconder aqui é só conforto: quem barra é o `requireAdmin` do /admin (404 para quem não é o dono).
 * Sem prefetch: o /admin registra cada visita no `admin_audit_log`.
 */
export const ADMIN_NAV_ITEM = {
  href: "/admin",
  label: "Admin",
  icon: "admin",
  hint: "Assinaturas, receita e operação do Bubbly.",
} as const;
