import { SECTIONS, type SectionKey } from "./sections";
import type { SettingsLine } from "./summary";

/** Uma coisa que falta resolver em Ajustes. Sem `href` é conexão: abre na própria lista. */
export type Pendencia = { section: SectionKey; text: string; action: "Conectar" | "Ligar" | "Resolver" | "Ver"; href?: string };

/** Só o que pede ação: conexão em âmbar, cobrança recusada e resposta nova. Opcional desligado não entra. */
export function pendencias(lines: SettingsLine[]): Pendencia[] {
  return lines.flatMap((l): Pendencia[] => {
    if (l.badge?.tone === "warn") {
      const action = l.section === "whatsapp" ? "Conectar" : l.badge.label === "Desligada" ? "Ligar" : "Ver";
      return [{ section: l.section, text: l.badge.label, action }];
    }
    if (!l.todo) return [];
    return [{ section: l.section, text: l.todo, action: l.section === "plano" ? "Resolver" : "Ver", href: SECTIONS[l.section].href }];
  });
}

/** O estado escrito na linha, uma vez só. Calendário ligado diz qual; as outras conexões, o selo. */
export function estadoDaLinha(l: SettingsLine): string {
  if (!l.badge || (l.section === "calendarios" && l.badge.tone === "ok")) return l.status;
  return l.badge.label;
}
