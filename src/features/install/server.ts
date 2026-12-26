import "server-only";
import { headers } from "next/headers";
import { isIosStoreApp, isNativeShell } from "./platform";

/** Palpite do servidor para `useIosStoreApp`: a primeira pintura já sai sem preço, sem piscar. */
export async function iosStoreRequest(): Promise<boolean> {
  return isIosStoreApp((await headers()).get("user-agent") ?? "");
}

/** O pedido veio do app da loja (iPhone ou Android)? */
export async function nativeShellRequest(): Promise<boolean> {
  return isNativeShell((await headers()).get("user-agent") ?? "");
}
