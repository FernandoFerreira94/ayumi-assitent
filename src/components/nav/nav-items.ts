import { canOpenPath } from "@/features/team/access";
import type { Role } from "@/features/team/permissions";
import type { NAV_ICONS } from "./nav-icons";

export type NavIconKey = keyof typeof NAV_ICONS;
export type NavGroup = "inicio" | "agenda" | "negocio" | "conta";
export type NavItem = { href: string; label: string; icon: NavIconKey; group: NavGroup };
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
 * Todas as telas do menu, na ordem das categorias (prancha gestão v2, tela 1: Ajustes = configurar, Gestão = acompanhar;
 * Planos foi para a Conta). Quem aparece para cada papel decide `navFor`.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/agenda", label: "Painel", icon: "painel", group: "inicio" },
  { href: "/pendencias", label: "Pendências", icon: "pendencias", group: "inicio" },
  { href: "/calendario", label: "Calendário", icon: "calendario", group: "agenda" },
  { href: "/agendamentos", label: "Agendamentos", icon: "agendamentos", group: "agenda" },
  { href: "/vagas", label: "Vagas", icon: "vagas", group: "agenda" },
  { href: "/gestao", label: "Gestão", icon: "gestao", group: "negocio" },
  { href: "/meus-numeros", label: "Meus números", icon: "meusNumeros", group: "negocio" },
  { href: "/equipe", label: "Equipe", icon: "equipe", group: "negocio" },
  { href: "/recursos", label: "Recursos", icon: "recursos", group: "negocio" },
  { href: "/clientes", label: "Clientes", icon: "clientes", group: "negocio" },
  { href: "/servicos", label: "Serviços", icon: "servicos", group: "negocio" },
  { href: "/financeiro", label: "Financeiro", icon: "financeiro", group: "negocio" },
  { href: "/ajustes", label: "Ajustes", icon: "ajustes", group: "conta" },
  { href: "/planos", label: "Planos", icon: "planos", group: "conta" },
];

/**
 * Telas que só a dona abre (nem a gerente, o papel com mais acesso depois dela): com equipe, o selo "Admin" avisa
 * que as outras não as veem. Vem do `canOpenPath` para não divergir de quem as páginas barram.
 */
const ownerOnly = (href: string) => !canOpenPath("admin", href);

/** Gestão compara a equipe: com uma profissional só não há o que comparar. */
const MIN_TEAM = 2;

function visible(role: Role, activePros: number, href: string): boolean {
  if (href === "/meus-numeros") return role === "professional";
  if (href === "/gestao") return role !== "professional" && activePros >= MIN_TEAM && canOpenPath(role, href);
  return canOpenPath(role, href);
}

/**
 * Menu por intenção para o papel e o tamanho da equipe agora (`activePros` = profissionais ativas; desativar a 2ª tira
 * Gestão e o selo, não é o plano do salão que decide). Grupo vazio não aparece; o da profissional chama "Meu trabalho".
 * Esconder aqui é conforto: quem barra é o `canOpenPath` nas páginas.
 */
export function navFor(role: Role, activePros: number): NavSection[] {
  const team = activePros >= MIN_TEAM;
  return NAV_GROUPS.map((g) => ({
    group: g.id,
    label: g.id === "negocio" && role === "professional" ? "Meu trabalho" : g.label,
    items: NAV_ITEMS.filter((i) => i.group === g.id && visible(role, activePros, i.href)).map((i) =>
      role === "owner" && team && ownerOnly(i.href) ? { ...i, admin: true as const } : i,
    ),
  })).filter((g) => g.items.length > 0);
}

/** A tela atual é a do item ou uma filha dela (/clientes/123 acende Clientes). */
export const isNavActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/**
 * Atalho do painel do dono (no fim da categoria Conta): só aparece quando o servidor diz `isAdmin` (lista ADMIN_USER_IDS, nunca enviada ao
 * cliente). Esconder aqui é só conforto: quem barra é o `requireAdmin` do /admin (404, 2FA e step-up de 7 dias).
 * Sem prefetch: o /admin registra cada visita no `admin_audit_log`.
 */
export const ADMIN_NAV_ITEM = { href: "/admin", label: "Admin", icon: "admin" } as const;
