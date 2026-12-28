import type { FeedbackKind, FeedbackMood } from "@/components/brand/moods";

export type ToastPayload = {
  kind: FeedbackKind;
  title: string;
  description?: string;
  duration?: number;
  action?: { label: string; onClick: () => void };
  cancel?: { label: string; onClick: () => void };
  id?: string | number;
  /** Expressão da Bolha quando difere do tipo (convite, pagamento, cancelamento). */
  mood?: FeedbackMood;
};

/** Quem mostra os avisos no lugar do Sonner (hoje, a pilha em vidro). */
export type ToastSink = {
  show(p: ToastPayload): string | number;
  dismiss(id?: string | number): void;
  owns(id: string | number): boolean;
};

let sink: ToastSink | null = null;

export const setToastSink = (s: ToastSink | null) => {
  sink = s;
};
export const getToastSink = () => sink;
