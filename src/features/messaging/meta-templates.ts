import type { TemplateKey } from "./notice";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { whatsappMetaAccounts, whatsappMetaTemplates } from "@/db/schema";
import { CODE_MINUTES } from "@/features/public-booking/otp-rules";
import { graphCall, graphNext, MetaGraphError } from "./meta-graph";
import { COPY_CODE_BUTTON, keyOfTemplate, TEMPLATES, templateName } from "./templates";

export type MetaAccount = { tenantId: string; wabaId: string; phoneNumberId: string; token: string; graphVersion: string };

/** Corpo do `POST /{waba}/message_templates` de um modelo do catálogo. `allow_category_change` fica de fora de propósito. */
export function templatePayload(k: TemplateKey) {
  const t = TEMPLATES[k];
  // Autenticação: o texto é da Meta, que só deixa ligar a recomendação de segurança, a validade e o botão
  if (t.category === "AUTHENTICATION")
    return {
      name: templateName(k),
      language: "pt_BR",
      category: t.category,
      components: [
        { type: "BODY", add_security_recommendation: true },
        { type: "FOOTER", code_expiration_minutes: CODE_MINUTES },
        { type: "BUTTONS", buttons: [{ type: "OTP", otp_type: "COPY_CODE", text: COPY_CODE_BUTTON }] },
      ],
    };
  const components: unknown[] = [
    { type: "BODY", text: t.body, example: { body_text: [[...t.example]] } },
  ];
  if (t.buttons?.length) components.push({ type: "BUTTONS", buttons: t.buttons.map((text) => ({ type: "QUICK_REPLY", text })) });
  return {
    name: templateName(k),
    language: "pt_BR",
    category: t.category,
    parameter_format: "POSITIONAL",
    components,
  };
}

/** Código da Meta para "já existe um modelo com esse nome": o estado dele chega pelo `syncTemplates`. */
const ALREADY_EXISTS = 2388024;

/** Sem `category` ou `rejectedReason`, o que já está gravado fica como está. */
type Row = { key: TemplateKey; status: string; category?: string | null; rejectedReason?: string | null };

/** Os modelos ficam em `whatsapp_meta_templates` nos dois provedores oficiais. */
export async function saveTemplate(tenantId: string, row: Row): Promise<void> {
  const { key, ...state } = row;
  await withTenant(tenantId, (tx) =>
    tx
      .insert(whatsappMetaTemplates)
      .values({ tenantId, key, ...state })
      .onConflictDoUpdate({
        target: [whatsappMetaTemplates.tenantId, whatsappMetaTemplates.key],
        set: { ...state, updatedAt: new Date() },
      }),
  );
}

/**
 * Cria na conta do salão os modelos que ainda não têm linha. A falha de um não impede os outros: quem faltar é
 * tentado de novo na próxima chamada (worker).
 */
export async function submitTemplates(a: MetaAccount, fetchImpl?: typeof fetch): Promise<void> {
  const known = await withTenant(a.tenantId, (tx) =>
    tx.select({ key: whatsappMetaTemplates.key }).from(whatsappMetaTemplates).where(eq(whatsappMetaTemplates.tenantId, a.tenantId)),
  );
  const have = new Set(known.map((r) => r.key));
  for (const key of Object.keys(TEMPLATES) as TemplateKey[]) {
    if (have.has(key)) continue;
    try {
      const res = await graphCall<{ status?: string; category?: string }>(
        { graphVersion: a.graphVersion, token: a.token, method: "POST", path: `/${a.wabaId}/message_templates`, body: templatePayload(key) },
        fetchImpl,
      );
      await saveTemplate(a.tenantId, { key, status: res.status ?? "PENDING", category: res.category ?? TEMPLATES[key].category, rejectedReason: null });
    } catch (e) {
      if (!(e instanceof MetaGraphError)) throw e;
      if (e.subcode !== ALREADY_EXISTS) console.error("[whatsapp] criar modelo", key, e.message);
    }
  }
}

type MetaTemplate = { name: string; status: string; category?: string; rejected_reason?: string; language: string };
type TemplatePage = { data?: MetaTemplate[]; paging?: { next?: string } };

/** Lê o estado de todos os modelos na Meta e grava os do catálogo (pt_BR). */
export async function syncTemplates(a: MetaAccount, fetchImpl?: typeof fetch): Promise<void> {
  let page: { path: string; query: Record<string, string> } | null = {
    path: `/${a.wabaId}/message_templates`,
    query: { fields: "name,status,category,rejected_reason,language", limit: "100" },
  };
  while (page) {
    const res: TemplatePage = await graphCall<TemplatePage>(
      { graphVersion: a.graphVersion, token: a.token, method: "GET", ...page },
      fetchImpl,
    );
    for (const t of res.data ?? []) {
      const key = keyOfTemplate(t.name);
      if (!key || t.language !== "pt_BR") continue;
      const reason = t.rejected_reason && t.rejected_reason !== "NONE" ? t.rejected_reason : null;
      await saveTemplate(a.tenantId, { key, status: t.status, category: t.category ?? null, rejectedReason: reason });
    }
    page = res.paging?.next ? graphNext(res.paging.next, a.graphVersion) : null;
  }
  await withTenant(a.tenantId, (tx) =>
    tx.update(whatsappMetaAccounts).set({ templatesSyncedAt: new Date() }).where(eq(whatsappMetaAccounts.tenantId, a.tenantId)),
  );
}
