"use client";

import { useSyncExternalStore } from "react";
import { finishPageTour } from "./actions";
import { PAGE_TOURS, type PageTourId } from "./pages";
import { TourPlayer } from "./Tour";

/**
 * O que já foi fechado nesta sessão do app. Protege contra página em cache (o servidor ainda diz "não vista") e contra
 * falha ao gravar: fechou, não volta a abrir na mesma sessão.
 */
const closed = new Set<PageTourId>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** "Rever o tour do app": esquece o que foi fechado. */
export function forgetClosedPageTours() {
  closed.clear();
}

export function PageTour({ id }: { id: PageTourId }) {
  // No servidor fica fechado: o balão depende do que existe na tela e da memória deste aparelho
  const open = useSyncExternalStore(
    subscribe,
    () => !closed.has(id),
    () => false,
  );
  const close = () => {
    closed.add(id);
    listeners.forEach((listener) => listener());
    // Sem await: o tour fecha na hora; se não gravar, o Set segura até a próxima sessão
    void finishPageTour(id);
  };
  return <TourPlayer key={id} steps={PAGE_TOURS[id]} open={open} onClose={close} />;
}
