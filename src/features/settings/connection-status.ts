import { ptAjustes } from "@/i18n/menu-pt";
import type { Traduz } from "@/i18n/entrada-pt";

/**
 * Selo de estado das conexões em Ajustes, para a dona ver de longe o que está ligado sem abrir nada.
 * ok = verde (ligado), warn = âmbar (precisa de ação), off = cinza (opcional e desligado).
 * Funções puras: o servidor resolve WhatsApp e calendários; a Notificação depende do aparelho e é resolvida
 * no cliente (`notificationsLine`) com o estado do push deste aparelho e a localização do salão.
 */
export type Tone = "ok" | "warn" | "off";
export type Badge = { tone: Tone; label: string };

/** Estado do push neste aparelho (navegador/PWA ou app da loja). */
export type PushState = "checking" | "unsupported" | "denied" | "off" | "on";

export type ResolvedLine = { status: string; badge?: Badge };

export function whatsappLine(state: "open" | "other" | "unavailable", t: Traduz = ptAjustes): ResolvedLine {
  if (state === "open") return { status: t("linha.whatsappOk"), badge: { tone: "ok", label: t("estado.conectado") } };
  if (state === "unavailable")
    return { status: t("linha.whatsappSem"), badge: { tone: "off", label: t("estado.semResposta") } };
  return { status: t("linha.whatsappOff"), badge: { tone: "warn", label: t("estado.desconectado") } };
}

export function calendarsLine(google: boolean, iphone: boolean, t: Traduz = ptAjustes): ResolvedLine {
  const on = [google ? t("linha.google") : null, iphone ? t("linha.iphone") : null].filter(Boolean);
  if (on.length) return { status: on.join(" · "), badge: { tone: "ok", label: t("estado.conectado") } };
  return { status: t("linha.calendariosOff"), badge: { tone: "off", label: t("estado.naoConectado") } };
}

/** Notificação junta os avisos deste aparelho e a localização (previsão do tempo do bom dia). */
export function notificationsLine(push: PushState, locationOn: boolean, t: Traduz = ptAjustes): ResolvedLine {
  const local = t(locationOn ? "linha.locLigada" : "linha.locDesligada");
  const ligada: Badge = { tone: "ok", label: t("estado.ligada") };
  const semLocal: Badge = { tone: "warn", label: t("estado.semLocalizacao") };
  switch (push) {
    case "checking":
      return { status: t("linha.verificando") };
    case "denied":
      return { status: t("linha.bloqueado"), badge: { tone: "warn", label: t("estado.bloqueada") } };
    case "off":
      return { status: t("linha.avisosOff", { local }), badge: { tone: "warn", label: t("estado.desligada") } };
    case "unsupported":
      return locationOn ? { status: t("linha.semSuporteLoc"), badge: ligada } : { status: t("linha.semSuporte"), badge: semLocal };
    case "on":
      return locationOn ? { status: t("linha.tudoLigado"), badge: ligada } : { status: t("linha.faltaLoc"), badge: semLocal };
  }
}

/** Resumo do grupo: "2 de 3 ativas" e quantas pedem ação. Linhas ainda sem selo (verificando) não contam. */
export function connectionsSummary(badges: ReadonlyArray<Badge | undefined>) {
  const known = badges.filter((b): b is Badge => !!b);
  return {
    active: known.filter((b) => b.tone === "ok").length,
    total: badges.length,
    attention: known.filter((b) => b.tone === "warn").length,
  };
}
