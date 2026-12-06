import type { NAV_ICONS } from "./nav-icons";

export type NavIconKey = keyof typeof NAV_ICONS;
export type NavGroup = "inicio" | "agenda" | "negocio" | "conta";
export type NavItem = { href: string; label: string; icon: NavIconKey; group: NavGroup };

/** Categorias do menu lateral, na ordem em que aparecem; o nome vira o título do grupo (no trilho, um tracinho). */
export const NAV_GROUPS: readonly { id: NavGroup; label: string }[] = [
  { id: "inicio", label: "Início" },
  { id: "agenda", label: "Agenda" },
  { id: "negocio", label: "Gestão" },
  { id: "conta", label: "Conta" },
];

/** Telas do menu lateral e do trilho, já na ordem das categorias (prancha de 01/12/2026). */
export const NAV_ITEMS: readonly NavItem[] = [
  { href: "/agenda", label: "Painel", icon: "painel", group: "inicio" },
  { href: "/pendencias", label: "Pendências", icon: "pendencias", group: "inicio" },
  { href: "/calendario", label: "Calendário", icon: "calendario", group: "agenda" },
  { href: "/agendamentos", label: "Agendamentos", icon: "agendamentos", group: "agenda" },
  { href: "/vagas", label: "Vagas", icon: "vagas", group: "agenda" },
  { href: "/clientes", label: "Clientes", icon: "clientes", group: "negocio" },
  { href: "/servicos", label: "Serviços", icon: "servicos", group: "negocio" },
  { href: "/produtos", label: "Produtos", icon: "produtos", group: "negocio" },
  { href: "/planos", label: "Planos", icon: "planos", group: "negocio" },
  { href: "/financeiro", label: "Financeiro", icon: "financeiro", group: "negocio" },
  { href: "/pagamentos", label: "Pagamentos", icon: "pagamentos", group: "negocio" },
  { href: "/ajustes", label: "Ajustes", icon: "ajustes", group: "conta" },
];

/** A tela atual é a do item ou uma filha dela (/clientes/123 acende Clientes). */
export const isNavActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/**
 * Atalho do painel do dono (no fim da categoria Conta): só aparece quando o servidor diz `isAdmin` (lista ADMIN_USER_IDS, nunca enviada ao
 * cliente). Esconder aqui é só conforto: quem barra é o `requireAdmin` do /admin (404, 2FA e step-up de 7 dias).
 * Sem prefetch: o /admin registra cada visita no `admin_audit_log`.
 */
export const ADMIN_NAV_ITEM = { href: "/admin", label: "Admin", icon: "admin" } as const;
