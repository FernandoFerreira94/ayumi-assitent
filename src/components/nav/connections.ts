"use client";

import { useEffect, useState } from "react";
import type { IconName, Tint } from "@/components/ui/Icon";
import { useLockStatus } from "@/features/native/use-lock-status";
import { usePushState } from "@/features/push/use-push-state";
import type { PushState } from "@/features/settings/connection-status";
import { LOCATION_CHANGED } from "@/features/settings/live-events";
import { SECTIONS } from "@/features/settings/sections";
import type { WhatsAppState } from "@/features/shell/status";
import { ptMenu } from "@/i18n/menu-pt";
import type { Traduz } from "@/i18n/entrada-pt";

/** As 4 verificações de Ajustes (WhatsApp, calendário, notificação, localização) que o menu mostra com ✓ ou ✕. */
export type ConnectionKey = "whatsapp" | "calendario" | "notificacao" | "localizacao" | "bloqueio";

export type ConnectionItem = {
  key: ConnectionKey;
  label: string;
  icon: IconName;
  tint: Tint;
  /** true = ligado (✓), false = desligado (✕), null = ainda verificando (sem selo). */
  ok: boolean | null;
  /** Onde ligar: a seção de Ajustes dessa conexão. */
  href: string;
};

export type ConnectionInput = {
  whatsapp: WhatsAppState;
  calendar: boolean;
  push: PushState;
  location: boolean;
  /** Bloqueio do app; vazio/null = não há o que ativar neste aparelho (o item não existe). */
  lock?: boolean | null;
};

/** Função pura (testável): estado das 4 conexões. WhatsApp só conta como ligado quando está aberto. */
export function connectionItems({ whatsapp, calendar, push, location, lock }: ConnectionInput): ConnectionItem[] {
  const items: ConnectionItem[] = [

    { key: "whatsapp", label: "WhatsApp", icon: "chat", tint: "green", ok: whatsapp === "open", href: SECTIONS.whatsapp.href },
    { key: "calendario", label: "Calendário", icon: "calendar", tint: "blue", ok: calendar, href: SECTIONS.calendarios.href },
    {
      key: "notificacao",
      label: "Notificação",
      icon: "bell",
      tint: "pink",
      ok: push === "checking" ? null : push === "on",
      href: `${SECTIONS.notificacoes.href}#avisos-celular`,
    },
    {
      key: "localizacao",
      label: "Localização",
      icon: "map",
      tint: "lavender",
      ok: location,
      href: `${SECTIONS.notificacoes.href}#localizacao`,
    },
  ];
  if (lock != null) items.push({ key: "bloqueio", label: "Bloqueio", icon: "lock", tint: "lavender", ok: lock, href: "/ajustes?aba=conta" });
  return items;
}

// O número vermelho e a frase contam só o que Ajustes cobra em "Falta": o resto é opcional e segue com ✕ no cartão
const REQUIRED: readonly ConnectionKey[] = ["whatsapp", "notificacao", "bloqueio"];
const missing = (items: readonly ConnectionItem[]) => items.filter((i) => i.ok === false && REQUIRED.includes(i.key));

/** Quantas obrigatórias estão desligadas (as que ainda estão verificando não contam). */
export const connectionsDown = (items: readonly ConnectionItem[]) => missing(items).length;

/** "WhatsApp e Localização desligados" (vazio quando está tudo ligado). */
export function downSentence(items: readonly ConnectionItem[], t: Traduz = ptMenu): string {
  const names = missing(items).map((i) => t(`conexoes.${i.key}`));
  if (names.length === 0) return "";
  const last = names[names.length - 1]!;
  const lista = names.length > 1 ? t("conexoes.e", { inicio: names.slice(0, -1).join(", "), fim: last }) : last;
  return t(names.length > 1 ? "conexoes.fraseVarios" : "conexoes.fraseUm", { lista });
}

/**
 * Estado ao vivo das 4 conexões para o menu. WhatsApp e calendário vêm do servidor; a notificação é do aparelho
 * (`usePushState`) e a localização acompanha o interruptor na hora (evento), como na lista de Ajustes.
 */
export function useConnections(initial: {
  whatsapp: WhatsAppState;
  calendar: boolean;
  locationOn: boolean;
}) {
  const push = usePushState();
  const lock = useLockStatus();
  const [location, setLocation] = useState<boolean | null>(null);
  useEffect(() => {
    const on = (e: Event) => setLocation((e as CustomEvent<boolean>).detail);
    window.addEventListener(LOCATION_CHANGED, on);
    return () => window.removeEventListener(LOCATION_CHANGED, on);
  }, []);
  const items = connectionItems({
    whatsapp: initial.whatsapp,
    calendar: initial.calendar,
    push,
    location: location ?? initial.locationOn,
    lock: lock?.available ? lock.open || lock.actions : null,
  });
  return { items, down: connectionsDown(items) };
}
