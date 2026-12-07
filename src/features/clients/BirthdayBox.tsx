import { errCode, log } from "@/lib/log";
import { loadBirthdays, type BirthdayItem } from "./birthday-data";
import { BirthdayChip } from "./BirthdayChip";

/** Chip de aniversários no Painel (celular e desktop). Se a consulta falhar, some: o Painel segue sem ele. */
export async function BirthdayBox({ tenantId, today }: { tenantId: string; today: string }) {
  let items: BirthdayItem[] = [];
  try {
    items = await loadBirthdays(tenantId, today);
  } catch (e) {
    log("error", "painel: falha ao carregar aniversários", errCode(e));
  }
  return <BirthdayChip items={items} today={today} />;
}
