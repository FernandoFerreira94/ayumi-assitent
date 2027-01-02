const MAIN = "page-main mx-auto min-h-dvh max-w-[520px] px-4 pb-36 pt-[max(env(safe-area-inset-top),14px)] md:px-6 md:pb-10 md:pt-7";

/** Classe do <main> das telas e dos loading.tsx: a tela carregando tem a mesma largura da pronta. */
export function pageMainClass(wide: boolean | "screen" = false): string {
  // "screen" (Painel): preenche a tela ao lado do menu; a regra em globals.css mantém os 1280 px só no ultrawide
  if (wide === "screen") return `${pageMainClass(true)} page-fill-screen`;
  return wide ? `${MAIN} md:max-w-[1280px] lg:px-8` : `${MAIN} md:max-w-[720px]`;
}
