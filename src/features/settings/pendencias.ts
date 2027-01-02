import { ptAjustes } from "@/i18n/menu-pt";
import type { Traduz } from "@/i18n/entrada-pt";
import { SECTIONS, type SectionKey } from "./sections";
import type { SettingsLine } from "./summary";

/** Uma coisa que falta resolver em Ajustes. Sem `href` é conexão: abre na própria lista. */
export type Pendencia = { section: SectionKey; text: string; action: string; href?: string };

/** Só o que pede ação: conexão em âmbar, cobrança recusada e resposta nova. Opcional desligado não entra. */
export function pendencias(lines: SettingsLine[], t: Traduz = ptAjustes): Pendencia[] {
  return lines.flatMap((l): Pendencia[] => {
    if (l.badge?.tone === "warn") {
      const action = t(l.section === "whatsapp" ? "acoes.conectar" : l.badge.label === t("estado.desligada") ? "acoes.ligar" : "acoes.ver");
      return [{ section: l.section, text: l.badge.label, action }];
    }
    if (!l.todo) return [];
    return [{ section: l.section, text: l.todo, action: t(l.section === "plano" ? "acoes.resolver" : "acoes.ver"), href: SECTIONS[l.section].href }];
  });
}

/** O estado escrito na linha, uma vez só. Calendário ligado diz qual; as outras conexões, o selo. */
export function estadoDaLinha(l: SettingsLine): string {
  if (!l.badge || (l.section === "calendarios" && l.badge.tone === "ok")) return l.status;
  return l.badge.label;
}
