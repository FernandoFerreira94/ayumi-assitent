"use client";

import { useEffect } from "react";
import { linkWidget } from "@/features/widget/actions";
import { widgetPlugin } from "./widget";
import { syncWidget } from "./widget-core";

/** Liga o widget da tela inicial (Android) à conta que está aberta. Não desenha nada. */
export function WidgetLink({ owner }: { owner: string }) {
  useEffect(() => {
    const p = widgetPlugin();
    if (p) void syncWidget(p, owner, location.origin, linkWidget);
  }, [owner]);
  return null;
}
