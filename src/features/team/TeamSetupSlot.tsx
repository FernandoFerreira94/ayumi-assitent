import "server-only";
import type { Actor } from "./permissions";
import { teamSetupState } from "./setup-checklist-server";
import { TeamSetupCard } from "./TeamSetupCard";

/** Passo a passo da equipe onde aparece (Painel e topo da Equipe). Nada para quem não deve ver. */
export async function TeamSetupSlot({ actor }: { actor: Actor & { tenantId: string } }) {
  const s = await teamSetupState(actor);
  if (!s.show) return null;
  return <TeamSetupCard steps={s.steps} doneCount={s.doneCount} accepted={s.accepted} />;
}
