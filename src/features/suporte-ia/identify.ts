/** Quem está escrevendo no número de suporte, descoberto só pelo telefone. */
export type TenantRef = { id: string; name: string };

export type Sender = { kind: "owner" | "staff" | "unknown"; tenants: TenantRef[] };

export type SenderLookup = {
  owners(phone: string): Promise<TenantRef[]>;
  staff(phone: string): Promise<TenantRef[]>;
};

/**
 * Chave de comparação de telefone: DDD + os 8 últimos dígitos.
 * Tira o 55 e o nono dígito para que "+55 (12) 99218-4940", "5512992184940" e o antigo
 * "1292184940" (sem o 9) casem. Também usada no código por e-mail.
 */
export function phoneKey(phone: string): string {
  let d = phone.replace(/\D/g, "");
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11 && d[2] === "9") d = d.slice(0, 2) + d.slice(3);
  return d;
}

/**
 * Dono vence profissional: se o número é dono de A e profissional de B, só A entra,
 * para nunca misturar dados de um estúdio onde a pessoa não manda.
 */
export async function identifySender(phoneE164: string, lookup: SenderLookup): Promise<Sender> {
  const owners = await lookup.owners(phoneE164);
  if (owners.length) return { kind: "owner", tenants: owners };
  const staff = await lookup.staff(phoneE164);
  if (staff.length) return { kind: "staff", tenants: staff };
  return { kind: "unknown", tenants: [] };
}
