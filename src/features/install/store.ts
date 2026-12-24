import appStore from "./app-store.json";
import type { InstallPlatform } from "./platform";

export type Store = "apple" | "google";

/** Página do Bubbly na Play Store (applicationId do app em mobile/). */
export const PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=br.app.bubbly";
export const APP_STORE_URL = appStore.url;
/** A chave mora no JSON porque o gerador do site (Node puro) lê a mesma. */
export const APP_STORE_LIVE: boolean = appStore.live;

/** Loja deste aparelho; o único lugar que decide isso. Computador não tem loja própria. */
export function storeFor(platform: InstallPlatform, live = APP_STORE_LIVE): Store | null {
  if (platform === "android") return "google";
  return platform === "ios" && live ? "apple" : null;
}
