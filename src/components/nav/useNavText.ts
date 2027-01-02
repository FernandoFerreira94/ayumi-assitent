"use client";

import { useTranslations } from "next-intl";
import type { Role } from "@/features/team/permissions";
import type { NavGroup } from "./nav-items";

/** Chave da tela nas mensagens do menu: "/ajustes/plano" vira "ajustes_plano". */
export const navKey = (href: string) => href.slice(1).replaceAll("/", "_");

/** O negócio muda de nome para quem não é dona: mesmo critério do `navFor`. */
export const groupKey = (group: NavGroup, role: Role) =>
  group === "negocio" && role === "professional"
    ? "meuTrabalho"
    : group === "negocio" && role === "reception"
      ? "balcao"
      : group;

/** Nomes, dicas e textos do menu no idioma da pessoa; os dados de `nav-items` seguem como estão. */
export function useNavText() {
  const t = useTranslations("menu");
  return {
    t,
    label: (href: string) => t(`itens.${navKey(href)}`),
    hint: (href: string) => t(`dicas.${navKey(href)}`),
    group: (group: NavGroup, role: Role) => t(`grupos.${groupKey(group, role)}`),
  };
}
