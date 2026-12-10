import type { FichaKind } from "../rules";

/**
 * Rascunho de ficha de um agendamento: a folha foi fechada sem salvar e, ao concluir o atendimento,
 * o app oferece salvar. Fica só em memória do módulo (some ao recarregar a página, de propósito).
 */
type Draft = { kind: FichaKind; data: unknown };

const drafts = new Map<string, Draft>();

export function setDraft(appointmentId: string, kind: FichaKind, data: unknown): void {
  drafts.set(appointmentId, { kind, data });
}

/** Devolve o rascunho e o remove: quem pega é quem passa a cuidar dele. */
export function takeDraft(appointmentId: string): Draft | null {
  const draft = drafts.get(appointmentId) ?? null;
  drafts.delete(appointmentId);
  return draft;
}

export function clearDraft(appointmentId: string): void {
  drafts.delete(appointmentId);
}
