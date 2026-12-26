"use client";

import { useEffect } from "react";
import { nativePushPlatform, savedToken } from "@/features/native/push";
import { subscribeNativePush, subscribePush } from "./actions";
import { webSubscription } from "./device";

async function resync() {
  const platform = nativePushPlatform();
  if (platform) {
    const token = savedToken();
    if (token) await subscribeNativePush({ platform, token });
    return;
  }
  const sub = await webSubscription();
  if (sub) await subscribePush(sub.toJSON());
}

/**
 * Manda de novo a inscrição deste aparelho ao abrir o app. A troca de senha apaga as dos outros aparelhos: quem
 * entra de novo volta a receber sozinho, sem o interruptor mentir "Ativo".
 */
export function PushResync() {
  useEffect(() => {
    // Extra: falhou, tenta na próxima abertura
    void resync().catch(() => undefined);
  }, []);
  return null;
}
