import "server-only";
import { headers } from "next/headers";
import { isIosStoreApp } from "./platform";

/** Palpite do servidor para `useIosStoreApp`: a primeira pintura já sai sem preço, sem piscar. */
export async function iosStoreRequest(): Promise<boolean> {
  return isIosStoreApp((await headers()).get("user-agent") ?? "");
}
