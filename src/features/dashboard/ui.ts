import type { Status } from "@/features/appointments/schema";

/** Situação do atendimento em aberto: o mesmo texto e cor na caixa do desktop e na gaveta. */
export const NEXT_STATUS: Partial<Record<Status, { text: string; cls: string }>> = {
  confirmed: { text: "Confirmou", cls: "bg-ok-bg text-ok" },
  pending_confirmation: { text: "Sem resposta ainda", cls: "bg-wait-bg text-wait" },
  reschedule_requested: { text: "Pediu para remarcar", cls: "bg-fail-bg text-fail" },
};

/** Caixa do Painel no desktop/tablet: vidro, mesmo raio do Financeiro. */
export const BOX = "glass rounded-[1.75rem] px-5 py-4";
/** Título da caixa (rótulo em caixa alta, como no Financeiro). */
export const BOX_TITLE = "flex items-center gap-2 pb-2 text-xs font-bold uppercase tracking-wide text-muted";
/** Link à direita do título. */
export const BOX_LINK = "ml-auto inline-flex min-h-9 items-center rounded-full px-2 text-sm font-bold normal-case tracking-normal text-primary-text";
