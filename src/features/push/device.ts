"use client";

import { nativePushPlatform, savedToken } from "@/features/native/push";
import { nativeEndpoint } from "./native-core";

/** Inscrição de aviso do navegador deste aparelho; null se não há (ou no app da loja, que usa token). */
export async function webSubscription(): Promise<PushSubscription | null> {
  if (nativePushPlatform() || !("serviceWorker" in navigator)) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** Endereço com que ESTE aparelho está inscrito nos avisos; null com os avisos desligados. */
export async function currentPushEndpoint(): Promise<string | null> {
  const platform = nativePushPlatform();
  if (platform) {
    const token = savedToken();
    return token ? nativeEndpoint(platform, token) : null;
  }
  return (await webSubscription())?.endpoint ?? null;
}
