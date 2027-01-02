"use client";

import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { AppStoreBadge } from "./AppStoreBadge";
import { PlayBadge } from "./PlayBadge";
import { detectPlatform, isNativeShell } from "./platform";
import { storeFor, type Store } from "./store";

const KEY = "bubbly:seguir-no-navegador";
const STANDALONE = "(display-mode: standalone)";

// Reserva para navegador sem sessionStorage (modo restrito, cookies bloqueados): vale até recarregar a página.
let memoryFlag = false;
const listeners = new Set<() => void>();

function readFlag(): boolean {
  try {
    return sessionStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

function markBrowser() {
  memoryFlag = true;
  try {
    sessionStorage.setItem(KEY, "1");
  } catch {
    // sem armazenamento: a variável do módulo segura até recarregar
  }
  listeners.forEach((l) => l());
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  const media = window.matchMedia(STANDALONE);
  media.addEventListener("change", onChange);
  return () => {
    listeners.delete(onChange);
    media.removeEventListener("change", onChange);
  };
}

/** App da loja, já instalado (aberto pelo ícone) ou a pessoa já escolheu seguir pelo navegador nesta aba. */
function snapshot(): boolean {
  return (
    isNativeShell(navigator.userAgent) ||
    window.matchMedia(STANDALONE).matches ||
    // Safari antigo do iPhone só avisa por aqui que foi aberto pelo ícone
    (navigator as { standalone?: boolean }).standalone === true ||
    memoryFlag ||
    readFlag()
  );
}

/**
 * Celular no navegador: "Baixe o Bubbly" antes do formulário de entrada. O servidor decide qual loja oferece (`store`);
 * aqui só se guarda a escolha de continuar, por aba. Quando o servidor não oferece (volta do Google com erro,
 * convite, confirmação de e-mail), a aba também fica marcada, para a tela não aparecer na frente do aviso
 * quando o endereço perder os parâmetros.
 */
export function StoreGate({
  store,
  mascot,
  children,
}: {
  store: Store | null;
  mascot: "bolha" | "topete";
  children: React.ReactNode;
}) {
  const t = useTranslations("login.loja");
  const released = useSyncExternalStore(subscribe, snapshot, () => false);

  useEffect(() => {
    if (!store && storeFor(detectPlatform(navigator.userAgent, navigator.maxTouchPoints))) markBrowser();
  }, [store]);

  if (!store || released) return <>{children}</>;

  return (
    // Aberto pelo ícone, o CSS esconde a tela antes mesmo do JavaScript liberar o formulário
    <main
      data-mascot={mascot}
      className="mx-auto grid min-h-dvh max-w-md content-center justify-items-center gap-4 px-6 py-10 text-center [@media(display-mode:standalone)]:hidden"
    >
      <Mascot kind={mascot} mood="happy" size={148} />
      <h1 className="text-2xl font-extrabold">{t("titulo")}</h1>
      <p className="text-sm font-semibold text-muted">
        {t("texto")}
      </p>
      {store === "apple" ? <AppStoreBadge height={62} /> : <PlayBadge width={240} />}
      <button type="button" onClick={markBrowser} className="min-h-11 px-4 text-sm font-bold text-muted underline">
        {t("seguir")}
      </button>
    </main>
  );
}
