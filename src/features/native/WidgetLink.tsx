"use client";

import { linkWidget } from "@/features/widget/actions";
import { useDeviceLink } from "./use-device-link";
import { widgetPlugin } from "./widget";

/** Liga o widget da tela inicial (Android e iPhone) à conta que está aberta. Não desenha nada. */
export function WidgetLink({ owner }: { owner: string }) {
  useDeviceLink(widgetPlugin, owner, linkWidget);
  return null;
}
