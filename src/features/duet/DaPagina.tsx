"use client";

import { useEffect } from "react";
import { AppMenu } from "@/components/nav/AppMenu";
import type { MenuData } from "@/components/nav/menu-data";
import { NotificationsSheet } from "@/features/notifications/NotificationsSheet";
import type { Aviso } from "@/features/notifications/core";
import { publicar } from "./casca";
import { useDuet } from "./useDuet";

/** O sino da página. Na casca do Duet quem o desenha é o topo: aqui só entrega os avisos que a página buscou. */
export function SinoDaPagina({ avisos, em }: { avisos: Aviso[]; em: number }) {
  const duet = useDuet();
  useEffect(() => publicar("avisos", avisos, em), [avisos, em]);
  return duet ? null : <NotificationsSheet avisos={avisos} />;
}

/** O menu do avatar. Na casca do Duet quem o desenha é o menu lateral. */
export function MenuDaPagina({ dados, em, version }: { dados: MenuData; em: number; version: string }) {
  const duet = useDuet();
  useEffect(() => publicar("menu", dados, em), [dados, em]);
  if (duet) return null;
  const { role, activePros, ownsOffers, userName, studioName, whatsapp, calendar, locationOn, pendencias, isAdmin } = dados;
  return <AppMenu {...{ role, activePros, ownsOffers, userName, studioName, whatsapp, calendar, locationOn, pendencias, isAdmin, version }} />;
}
