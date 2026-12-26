import type { FeedbackKind } from "@/components/brand/moods";

let ultimo: { kind: FeedbackKind; em: number } | null = null;

/** O `notify` conta aqui cada aviso que mostra. */
export const contaAviso = (kind: FeedbackKind) => {
  ultimo = { kind, em: Date.now() };
};

/** Tipo do último aviso, se saiu a partir de `t`: o botão de vidro só mostra o visto se o app disse que deu certo. */
export const avisoDesde = (t: number) => (ultimo && ultimo.em >= t ? ultimo.kind : null);
