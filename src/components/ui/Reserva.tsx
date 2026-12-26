"use client";

import { Component, Suspense, type ReactNode } from "react";

/** O arquivo não veio (sem internet, ou uma versão nova tirou o antigo do ar). O texto muda em cada navegador. */
const notLoaded = (e: unknown) =>
  e instanceof Error &&
  (e.name === "ChunkLoadError" || /load(ing)? chunk|dynamically imported module|importing a module script/i.test(e.message));

type Props = { children: ReactNode; fallback: ReactNode; failed?: ReactNode };

class Boundary extends Component<Props, { error: unknown }> {
  state = { error: null };
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!notLoaded(error)) throw error;
    return this.props.failed ?? this.props.fallback;
  }
}

/**
 * `<Suspense>` das peças de vidro, que são baixadas à parte: se o arquivo não vier, fica o `fallback` (o de sempre)
 * em vez de a tela inteira virar "Algo deu errado". `failed` troca o que aparece quando o `fallback` é só um "carregando".
 */
export function Reserva({ children, fallback, failed }: Props) {
  return (
    <Boundary fallback={fallback} failed={failed}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </Boundary>
  );
}
