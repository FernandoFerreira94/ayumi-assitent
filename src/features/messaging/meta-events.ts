/** Eventos da conta na Meta (modelo, número, desconexão), tirados do corpo do webhook. */
export type MetaEvent = { wabaId: string } & (
  | { type: "template"; name: string; status: string; category: string | null; reason: string | null }
  | { type: "category"; name: string; category: string }
  | { type: "removed"; reason: string | null }
  | { type: "reconnected" }
);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function toEvent(entryId: string | null, field: string | null, value: Obj): MetaEvent | null {
  const event = str(value.event);
  // Em PARTNER_REMOVED o `entry.id` não é a conta do salão: ela vem em `waba_info`
  const wabaId = event === "PARTNER_REMOVED" ? str(obj(value.waba_info)?.waba_id) : entryId;
  if (!wabaId) return null;
  const name = str(value.message_template_name);

  if (field === "message_template_status_update") {
    const reason = str(value.reason);
    return name && event
      ? {
          wabaId,
          type: "template",
          name,
          status: event,
          category: str(value.message_template_category),
          reason: reason === "NONE" ? null : reason,
        }
      : null;
  }
  if (field === "template_category_update") {
    // Sem `previous_category` é só o aviso de que a Meta ainda vai reclassificar
    const category = str(value.new_category);
    return name && category && str(value.previous_category) ? { wabaId, type: "category", name, category } : null;
  }
  if (field === "account_update") {
    if (event === "PARTNER_REMOVED" || event === "ACCOUNT_OFFBOARDED")
      return { wabaId, type: "removed", reason: str(obj(value.disconnection_info)?.reason) };
    if (event === "ACCOUNT_RECONNECTED") return { wabaId, type: "reconnected" };
  }
  return null;
}

/** Nunca lança por formato inesperado; o que não é evento de conta é ignorado. */
export function parseMetaEvents(body: unknown): MetaEvent[] {
  const events: MetaEvent[] = [];
  for (const rawEntry of arr(obj(body)?.entry)) {
    const entry = obj(rawEntry);
    for (const rawChange of arr(entry?.changes)) {
      const change = obj(rawChange);
      const value = obj(change?.value);
      const parsed = value ? toEvent(str(entry?.id), str(change?.field), value) : null;
      if (parsed) events.push(parsed);
    }
  }
  return events;
}
