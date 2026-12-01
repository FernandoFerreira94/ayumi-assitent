/**
 * Quem precisa ver as telas "Você" e "Seu salão", e por onde a entrada começa.
 * Funções puras: a tela e o banco ficam em EntryFlow / server.
 */
import { hasFullOwnerName } from "@/features/salon/owner-name";
import type { EntryStep } from "./steps";

export type ProfileFields = {
  ownerName: string | null;
  name: string | null;
  businessPhone: string | null;
  segments: readonly string[] | null;
};

/**
 * Perfil completo para pular as telas novas: nome e sobrenome (um campo só, duas palavras),
 * nome do salão e pelo menos um segmento. Telefone e endereço não entram: são opcionais,
 * e exigir o telefone aqui prenderia em /primeiro-acesso quem preferiu não informar.
 */
export function isProfileComplete(p: ProfileFields): boolean {
  return (
    hasFullOwnerName(p.ownerName) &&
    (p.name?.trim().length ?? 0) >= 2 &&
    (p.segments?.length ?? 0) >= 1
  );
}

/** Entra em /primeiro-acesso se a entrada ainda não acabou ou se faltam os dados do salão. */
export function shouldEnterEntry(onboardingPending: boolean, profileComplete: boolean): boolean {
  return onboardingPending || !profileComplete;
}

/** Primeira tela: volta do Google cai na Agenda; perfil completo pula Você e Seu salão. */
export function startEntryAt(opts: { backFromGoogle: boolean; profileComplete: boolean }): EntryStep {
  if (opts.backFromGoogle) return "calendar";
  return opts.profileComplete ? "hours" : "you";
}

/** Conta nova segue para Horários. Conta antiga só preenche o perfil e volta à agenda. */
export function continuesToHours(onboardingPending: boolean): boolean {
  return onboardingPending;
}
