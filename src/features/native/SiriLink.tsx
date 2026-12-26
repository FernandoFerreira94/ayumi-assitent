"use client";

import { useEffect } from "react";
import { linkSiri } from "@/features/siri/actions";
import { siriPlugin } from "./siri";
import { syncWidget } from "./widget-core";

/** Liga a Siri (iPhone) à conta que está aberta. Não desenha nada. */
export function SiriLink({ owner }: { owner: string }) {
  useEffect(() => {
    const p = siriPlugin();
    if (p) void syncWidget(p, owner, location.origin, linkSiri);
  }, [owner]);
  return null;
}
