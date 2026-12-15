import type { Role } from "./permissions";

/**
 * Passo a passo do salão Empresa (prancha tela 7). Função pura: cada passo se marca sozinho pelos dados que
 * `setup-checklist-server.ts` junta. A ordem é a da prancha.
 */
export const SETUP_STEPS = [
  "add_professionals",
  "send_invites",
  "hours",
  "roles_and_terms",
  "features",
  "salon_calendar",
  "whatsapp",
] as const;
export type SetupStep = (typeof SETUP_STEPS)[number];

export type SetupFacts = {
  role: Role;
  plan: "individual" | "empresa";
  /** Respondeu "com equipe" no primeiro acesso */
  worksWithTeam: boolean;
  /** Tocou em "Fazer depois" */
  dismissed: boolean;
  /** Profissionais ativas */
  pros: {
    id: string;
    isOwner: boolean;
    hasLogin: boolean;
    hasInvite: boolean;
    termsSaved: boolean;
    hasHours: boolean;
  }[];
  /** Abriu ou salvou Ajustes > Recursos */
  featuresSeen: boolean;
  /** A dona tem Google conectado ou o link do iPhone ligado */
  ownerCalendar: boolean;
  whatsapp: boolean;
};

export type SetupState = { show: boolean; doneCount: number; steps: { step: SetupStep; done: boolean }[] };

/**
 * Estado do passo a passo. Aparece só para a dona, quando o salão é Empresa ou ela respondeu "com equipe", e
 * some quando ela dispensa ou termina. Convite e vínculo valem para as outras profissionais (a dona não convida
 * nem paga comissão a si mesma); expediente, para todas as ativas.
 */
export function setupState(f: SetupFacts): SetupState {
  const team = f.pros.filter((p) => !p.isOwner);
  const done: Record<SetupStep, boolean> = {
    add_professionals: f.pros.length >= 2,
    send_invites: team.length > 0 && team.every((p) => p.hasLogin || p.hasInvite),
    hours: f.pros.length > 0 && f.pros.every((p) => p.hasHours),
    roles_and_terms: team.length > 0 && team.every((p) => p.termsSaved),
    features: f.featuresSeen,
    salon_calendar: f.ownerCalendar,
    whatsapp: f.whatsapp,
  };
  const steps = SETUP_STEPS.map((step) => ({ step, done: done[step] }));
  const doneCount = steps.filter((s) => s.done).length;
  const show =
    f.role === "owner" && (f.plan === "empresa" || f.worksWithTeam) && !f.dismissed && doneCount < steps.length;
  return { show, doneCount, steps };
}
