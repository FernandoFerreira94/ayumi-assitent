"use client";

import { linkSiri } from "@/features/siri/actions";
import { siriPlugin } from "./siri";
import { useDeviceLink } from "./use-device-link";

/** Liga a Siri (iPhone) à conta que está aberta. Não desenha nada. */
export function SiriLink({ owner }: { owner: string }) {
  useDeviceLink(siriPlugin, owner, linkSiri);
  return null;
}
