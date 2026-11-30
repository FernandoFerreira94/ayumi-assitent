"use client";

import { useSyncExternalStore } from "react";
import { currentPosition, locationGranted } from "@/features/owner-notices/device-location";
import { salonWeatherCoords } from "@/features/owner-notices/actions";
import { type Coords, forecastNow, type Forecast, type WeatherNow } from "@/features/owner-notices/weather";

/**
 * Clima do lugar do aparelho para a Bolha (roupa e falas do balão). Uma busca só para a tela toda (sidebar e
 * Painel leem a mesma), guardada no aparelho por 30 min. Usa a localização do aparelho só se a permissão já foi
 * dada (nunca abre o pedido sozinho); sem ela (o PWA do iPhone esquece a permissão a cada abertura), usa o lugar
 * do estúdio. Sem lugar nenhum ou sem rede, fica null e a Bolha sai como sempre.
 */
export type Weather = { now: WeatherNow; today: Forecast };

const KEY = "bubbly-weather";
const TTL = 30 * 60_000;

let value: Weather | null = null;
let loading = false;
const listeners = new Set<() => void>();

function set(w: Weather) {
  value = w;
  listeners.forEach((l) => l());
}

function cached(): Weather | null {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "null") as { at: number; w: Weather } | null;
    return c && Date.now() - c.at < TTL ? c.w : null;
  } catch {
    return null;
  }
}

/** Posição do aparelho (se liberada) ou, na falta, o lugar do estúdio. */
async function whereAmI(): Promise<Coords | null> {
  if (await locationGranted()) {
    const pos = await currentPosition().catch(() => null);
    if (pos) return { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
  }
  return salonWeatherCoords().catch(() => null);
}

async function load() {
  if (loading) return;
  loading = true;
  try {
    const hit = cached();
    if (hit) return set(hit);
    const coords = await whereAmI();
    if (!coords) return;
    const w = await forecastNow(coords);
    if (!w) return;
    localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), w }));
    set(w);
  } catch {
    // sem posição ou sem rede: a Bolha fica com o desenho de sempre
  } finally {
    loading = false;
  }
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  if (!value || !cached()) void load();
  return () => listeners.delete(onChange);
}

export function useWeather(): Weather | null {
  return useSyncExternalStore(
    subscribe,
    () => value,
    () => null,
  );
}
