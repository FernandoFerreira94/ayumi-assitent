import { GoogleApiError, GoogleAuthError } from "@/features/google/calendar";
import { toBirthday, type Birthday } from "@/features/clients/birthday-rules";
import { toClientE164 } from "@/lib/phone";
import type { GPerson } from "./google-sync-rules";
import { normalize, type Parsed } from "./parse";

type Person = {
  resourceName?: string;
  names?: { displayName?: string }[];
  phoneNumbers?: { value?: string }[];
  emailAddresses?: { value?: string }[];
  birthdays?: { date?: { day?: number; month?: number } }[];
};
type Page = { connections?: Person[]; nextPageToken?: string };

/** Todas as páginas de `people/me/connections` (até 20 x 1000). 401/403 = permissão ausente ou expirada: reconectar. */
async function fetchConnections(accessToken: string, personFields: string, fetchImpl: typeof fetch): Promise<Person[]> {
  const all: Person[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < 20; page++) {
    const url = new URL("https://people.googleapis.com/v1/people/me/connections");
    url.searchParams.set("personFields", personFields);
    url.searchParams.set("pageSize", "1000");
    if (pageToken) url.searchParams.set("pageToken", pageToken);
    let res: Response;
    try {
      res = await fetchImpl(url, { headers: { authorization: `Bearer ${accessToken}` } });
    } catch {
      throw new GoogleApiError("rede");
    }
    if (res.status === 401 || res.status === 403) throw new GoogleAuthError(String(res.status));
    if (!res.ok) throw new GoogleApiError(String(res.status));
    const body = (await res.json()) as Page;
    all.push(...(body.connections ?? []));
    pageToken = body.nextPageToken;
    if (!pageToken) break;
  }
  return all;
}

/** Lê os contatos do Google para a importação (prévia). */
export async function fetchGoogleContacts(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<Parsed> {
  const raw: { name: string; phone: string; email?: string; birthday?: Birthday }[] = [];
  for (const p of await fetchConnections(accessToken, "names,phoneNumbers,emailAddresses,birthdays", fetchImpl)) {
    const name = p.names?.[0]?.displayName ?? "";
    const phones = p.phoneNumbers ?? [];
    const email = p.emailAddresses?.[0]?.value ?? "";
    // Só vale data com dia e mês (o Google também guarda aniversário só com o ano)
    const birthday = p.birthdays?.map((b) => toBirthday(b.date?.day, b.date?.month)).find(Boolean);
    if (phones.length === 0) raw.push({ name, phone: "" });
    for (const ph of phones) raw.push({ name, phone: ph.value ?? "", email, birthday });
  }
  return normalize(raw);
}

/** Contatos com id, nome (normalizado como na importação) e telefones em E.164, para a checagem do vínculo. */
export async function fetchGooglePeople(accessToken: string, fetchImpl: typeof fetch = fetch): Promise<GPerson[]> {
  const out: GPerson[] = [];
  for (const p of await fetchConnections(accessToken, "names,phoneNumbers", fetchImpl)) {
    const name = (p.names?.[0]?.displayName ?? "").trim().replace(/\s+/g, " ").slice(0, 80);
    const phones = [...new Set((p.phoneNumbers ?? []).map((ph) => toClientE164(ph.value ?? "")).filter((x): x is string => !!x))];
    if (p.resourceName && name.length >= 2) out.push({ id: p.resourceName, name, phones });
  }
  return out;
}
