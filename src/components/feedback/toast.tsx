"use client";

import { lazy } from "react";
import { toast, Toaster, type ExternalToast } from "sonner";
import { Mascot } from "@/components/brand/Mascot";
import { FEEDBACK_MOOD, type FeedbackKind, type FeedbackMood } from "@/components/brand/moods";
import { type ErrorCode } from "@/lib/errors";
import { haptic } from "@/features/native/haptics";
import { useGlass } from "@/features/glass/useGlass";
import { contaAviso } from "./ultimo-aviso";
import { getToastSink, type ToastPayload } from "./toast-sink";
import { Reserva } from "@/components/ui/Reserva";
import { agora } from "@/i18n/agora";
import { errorNow } from "@/i18n/errorNow";

// Pilha em vidro só com a chave da conta; até ela carregar, o aviso sai pelo Sonner
const GlassToasts = lazy(() => import("./GlassToasts").then((m) => ({ default: m.GlassToasts })));

/** Os cinco tipos de toast do app; a expressão de cada um vem de FEEDBACK_MOOD (brand/moods.ts). */
export type ToastKind = FeedbackKind;

const icon = (mood: FeedbackMood) => <Mascot mood={FEEDBACK_MOOD[mood]} size={34} />;

/** Toast no topo, abaixo da Dynamic Island, em vidro. */
export function AppToaster() {
  const glass = useGlass();
  return (
    <>
    {glass ? (
      <Reserva fallback={null}>
        <GlassToasts />
      </Reserva>
    ) : null}
    <Toaster
      position="top-center"
      offset={{ top: "max(calc(env(safe-area-inset-top) + 8px), 20px)", left: 14, right: 14 }}
      mobileOffset={{ top: "max(calc(env(safe-area-inset-top) + 8px), 20px)", left: 14, right: 14 }}
      visibleToasts={3}
      // Rede de segurança: mesmo um toast chamado direto no sonner nunca mostra o ícone padrão dele
      icons={{
        success: icon("success"),
        error: icon("error"),
        warning: icon("warning"),
        info: icon("info"),
      }}
      toastOptions={{ unstyled: false, classNames: { toast: "app-toast" } }}
    />
    </>
  );
}

type ShowOptions = Omit<ToastPayload, "kind" | "title">;

function show(kind: ToastKind, title: string, opts: ShowOptions = {}) {
  contaAviso(kind);
  // No app da loja, o resultado também vibra (sucesso, aviso, erro)
  if (kind === "success" || kind === "warning" || kind === "error") haptic(kind);
  const sink = getToastSink();
  const { id, mood, ...rest } = opts;
  // Aviso que nasceu no Sonner (id dele) termina no Sonner
  if (sink && (id === undefined || sink.owns(id))) return sink.show({ kind, title, ...opts });
  const fn = kind === "loading" ? toast.loading : toast[kind];
  const sonner: ExternalToast = { icon: icon(mood ?? kind), ...rest };
  if (id !== undefined) sonner.id = id;
  return fn(title, sonner);
}

/**
 * Único ponto de entrada para toasts (nada de `toast.*` do sonner nas telas, nem ícone solto).
 * Cada tipo traz a Bolha com a expressão certa.
 */
export const notify = {
  success: (title: string, description?: string, id?: string | number, mood?: FeedbackMood) =>
    show("success", title, { description, id, mood }),
  info: (title: string, description?: string) => show("info", title, { description }),
  /** Aviso: deu certo ou foi barrado, mas a pessoa precisa saber de algo (ex.: salvou sem ir ao Google). */
  warning: (title: string, description?: string) => show("warning", title, { description }),
  /** Em andamento. Devolve o id: passe-o como 3º argumento de success para virar o resultado. */
  loading: (title: string, description?: string) => show("loading", title, { description }),
  dismiss: (id?: string | number) => {
    const sink = getToastSink();
    if (id === undefined || sink?.owns(id)) sink?.dismiss(id);
    if (id === undefined || !sink?.owns(id)) toast.dismiss(id);
  },
  /** Convite com um botão de ação (ex.: instalar o app). */
  invite: (title: string, description: string, onAction: () => void) =>
    show("info", title, {
      description,
      duration: 9000,
      mood: "success",
      action: { label: agora("ui")("comoInstalar"), onClick: onAction },
    }),
  /** Pergunta curta com botão de ação e um "Agora não" (ex.: salvar a ficha do atendimento). Some em 10 s. */
  ask: (title: string, actionLabel: string, onAction: () => void, cancelLabel = agora("ui")("agoraNao")) =>
    show("info", title, {
      duration: 10000,
      action: { label: actionLabel, onClick: onAction },
      cancel: { label: cancelLabel, onClick: () => {} },
    }),
  error: (code: ErrorCode | undefined, retry?: () => void) =>
    show("error", errorNow(code), retry ? { action: { label: agora("ui")("tentarDeNovo"), onClick: retry } } : undefined),
  /** Falha explicada na hora, com texto próprio, sem código de erro do servidor. */
  problem: (title: string, description?: string) => show("error", title, { description }),
  /** Ação já feita, com Desfazer por 6 s. "warning" para o que a pessoa pode estranhar (cancelar, faltou). */
  undoable: (
    title: string,
    undo: () => void,
    description?: string,
    kind: "success" | "warning" = "success",
    mood?: FeedbackMood,
  ) => show(kind, title, { description, duration: 6000, mood, action: { label: agora("ui")("desfazer"), onClick: undo } }),
};
