"use client";

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { emitPushChanged } from "@/features/settings/live-events";
import { nativePushPlatform } from "@/features/native/push";
import { detectPlatform } from "@/features/install/platform";
import { subscribePush, unsubscribePush } from "./actions";
import { NativePushToggle } from "./NativePushToggle";
import { keyToBytes } from "./enable";
import { PushCard } from "./PushCard";

type State = "checking" | "unsupported" | "denied" | "off" | "on";

const noop = () => () => {};

/** Computador: nem iOS nem Android (o iPad entra como iOS pelo toque). Servidor e hidratação: false. */
const isDesktopBrowser = () => detectPlatform(navigator.userAgent, navigator.maxTouchPoints) === "other";

/**
 * Ajustes > Notificação: liga os avisos neste aparelho, sem texto longo nem botão de teste (o que chega é dito no tour).
 * No app da loja usa o push nativo (FCM/APNs); no navegador/PWA, o Web Push.
 */
export function PushToggle({
  publicKey,
  nativeReady,
}: {
  publicKey: string | null;
  nativeReady: { android: boolean; ios: boolean };
}) {
  const platform = useSyncExternalStore(noop, nativePushPlatform, () => null);
  const desktop = useSyncExternalStore(noop, isDesktopBrowser, () => false);
  if (platform) return <NativePushToggle platform={platform} ready={nativeReady[platform]} />;
  // No computador não há aviso de celular para ativar: explica a limitação em vez de um interruptor travado
  if (desktop)
    return (
      <PushCard
        hint="Os avisos funcionam no celular, com o app do Bubbly instalado. No computador não há o que ativar."
        showSwitch={false}
        checked={false}
        busy={false}
        disabled
        onChange={() => {}}
      />
    );
  return <WebPushToggle publicKey={publicKey} />;
}

function WebPushToggle({ publicKey }: { publicKey: string | null }) {
  const [state, setState] = useState<State>("checking");
  const [pending, start] = useTransition();
  const firstCheck = useRef(true);
  // Avisa o selo de Conexões quando o interruptor muda (a primeira leitura não é mudança)
  useEffect(() => {
    if (state === "checking") return;
    if (firstCheck.current) {
      firstCheck.current = false;
      return;
    }
    emitPushChanged();
  }, [state]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!publicKey || !("serviceWorker" in navigator) || !("PushManager" in window))
        return alive && setState("unsupported");
      if (Notification.permission === "denied") return alive && setState("denied");
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (alive) setState(sub ? "on" : "off");
    })().catch(() => alive && setState("unsupported"));
    return () => {
      alive = false;
    };
  }, [publicKey]);

  function enable() {
    start(async () => {
      try {
        const perm = await Notification.requestPermission();
        if (perm !== "granted") {
          setState(perm === "denied" ? "denied" : "off");
          notify.warning(
            "Avisos bloqueados neste iPhone",
            "Libere em Ajustes do iPhone > Notificações e tente de novo.",
          );
          return;
        }
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyToBytes(publicKey!),
        });
        const res = await subscribePush(sub.toJSON());
        if (!res.ok) {
          await sub.unsubscribe();
          notify.error(res.code, enable);
          return;
        }
        setState("on");
        notify.success("Avisos ligados neste aparelho");
      } catch {
        notify.error("NETWORK", enable);
      }
    });
  }

  function disable() {
    start(async () => {
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub) {
          const res = await unsubscribePush(sub.endpoint);
          if (!res.ok) {
            notify.error(res.code, disable);
            return;
          }
          await sub.unsubscribe();
        }
        setState("off");
        notify.success("Avisos desligados neste aparelho");
      } catch {
        notify.error("NETWORK", disable);
      }
    });
  }

  const hint: Record<State, string> = {
    checking: "Verificando…",
    unsupported: "Disponível quando o app estiver instalado na tela de início e configurado.",
    denied: "Bloqueado nos Ajustes do iPhone. Libere as notificações do app para ativar.",
    off: "Receba um aviso quando houver pendências na agenda.",
    on: "Ativo neste aparelho.",
  };

  return (
    <PushCard
      hint={hint[state]}
      showSwitch={state !== "checking"}
      checked={state === "on"}
      busy={pending}
      disabled={state === "unsupported" || state === "denied"}
      onChange={(on) => (on ? enable() : disable())}
    />
  );
}
