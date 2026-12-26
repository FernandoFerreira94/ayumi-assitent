import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { whatsappGupshupAccounts, whatsappMetaTemplates } from "@/db/schema";
import { CODE_MINUTES } from "@/features/public-booking/otp-rules";
import { gupshupCall, GupshupError } from "./gupshup-api";
import { saveTemplate } from "./meta-templates";
import { TEMPLATE_VARS, type TemplateKey } from "./notice";
import { COPY_CODE_BUTTON, keyOfTemplate, renderTemplate, TEMPLATES, templateName } from "./templates";

// Os mesmos modelos da Meta, criados e conferidos pela Partner API da Gupshup.

/** `token` é o do app (`gupshup-token.ts`). */
type App = { appId: string; token: string };

/** Limite de chamadas deles: 10 criações por minuto. */
const RATE_LIMIT_STATUS = 429;
const RATE_LIMIT_CODE = 4001;
/** Status em que o modelo deixou de existir lá e pode ser criado de novo. */
const GONE = "DELETED";

const PAGE_SIZE = 100;
/** Teto contra paginação sem fim: cobre os 6.000 modelos que uma conta da Meta aceita. */
const MAX_PAGES = 60;

const appPath = (a: App) => `/partner/app/${encodeURIComponent(a.appId)}`;

/** Formulário do `POST /partner/app/{appId}/templates` de um modelo do catálogo. */
export function gupshupTemplateForm(k: TemplateKey): Record<string, string> {
  const t = TEMPLATES[k];
  const form: Record<string, string> = {
    elementName: templateName(k),
    languageCode: "pt_BR",
    category: t.category,
    templateType: "TEXT",
    vertical: t.label,
    content: t.body,
    example: renderTemplate(k, Object.fromEntries(TEMPLATE_VARS[k].map((name, i) => [name, t.example[i]!]))),
    enableSample: "true",
    allowTemplateCategoryChange: "false",
  };
  if (t.category === "AUTHENTICATION")
    return {
      ...form,
      buttons: JSON.stringify([{ type: "OTP", otp_type: "COPY_CODE", text: COPY_CODE_BUTTON }]),
      addSecurityRecommendation: "true",
      codeExpirationMinutes: String(CODE_MINUTES),
    };
  if (t.buttons?.length) form.buttons = JSON.stringify(t.buttons.map((text) => ({ type: "QUICK_REPLY", text })));
  return form;
}

type Created = { template?: { status?: string; category?: string } } | null;

/**
 * Cria na conta do salão os modelos que ainda não existem lá. A falha de um não impede os outros; no limite de
 * chamadas para sem erro. Quem faltar é tentado de novo na próxima chamada (worker).
 */
export async function submitGupshupTemplates(tenantId: string, a: App, fetchImpl?: typeof fetch): Promise<void> {
  const known = await withTenant(tenantId, (tx) =>
    tx
      .select({ key: whatsappMetaTemplates.key, status: whatsappMetaTemplates.status })
      .from(whatsappMetaTemplates)
      .where(eq(whatsappMetaTemplates.tenantId, tenantId)),
  );
  const have = new Set(known.filter((r) => r.status !== GONE).map((r) => r.key));
  for (const key of Object.keys(TEMPLATES) as TemplateKey[]) {
    if (have.has(key)) continue;
    try {
      const res = await gupshupCall<Created>(
        { method: "POST", path: `${appPath(a)}/templates`, token: a.token, form: gupshupTemplateForm(key) },
        fetchImpl,
      );
      await saveTemplate(tenantId, {
        key,
        status: res?.template?.status ?? "PENDING",
        category: res?.template?.category ?? TEMPLATES[key].category,
        rejectedReason: null,
      });
    } catch (e) {
      if (!(e instanceof GupshupError)) throw e;
      if (e.status === RATE_LIMIT_STATUS || e.code === RATE_LIMIT_CODE) return;
      console.error("[whatsapp] criar modelo", key, e.message);
    }
  }
}

type Listed = { elementName?: string; status?: string; category?: string; languageCode?: string };
type ListPage = { templates?: Listed[] } | null;

/**
 * Lê o estado de todos os modelos na Gupshup e grava os do catálogo (pt_BR). A lista não traz o motivo da recusa:
 * ele chega pelo webhook e não é apagado aqui.
 */
export async function syncGupshupTemplates(tenantId: string, a: App, fetchImpl?: typeof fetch): Promise<void> {
  // A lista pode trazer um apagado junto do ativo de mesmo nome, em qualquer ordem: o ativo vence
  const alive = new Set<TemplateKey>();
  for (let pageNo = 1; pageNo <= MAX_PAGES; pageNo++) {
    const res = await gupshupCall<ListPage>(
      {
        method: "GET",
        path: `${appPath(a)}/template/list`,
        token: a.token,
        query: { pageNo: String(pageNo), pageSize: String(PAGE_SIZE) },
      },
      fetchImpl,
    );
    const page = res?.templates ?? [];
    for (const t of page) {
      const key = keyOfTemplate(t.elementName ?? "");
      if (!key || t.languageCode !== "pt_BR" || !t.status) continue;
      if (t.status !== GONE) alive.add(key);
      else if (alive.has(key)) continue;
      // Sem categoria no item, a gravada fica: apagá-la travaria o envio do modelo
      await saveTemplate(tenantId, { key, status: t.status, category: t.category || undefined });
    }
    if (page.length < PAGE_SIZE) break;
  }
  await withTenant(tenantId, (tx) =>
    tx
      .update(whatsappGupshupAccounts)
      .set({ templatesSyncedAt: new Date() })
      .where(eq(whatsappGupshupAccounts.tenantId, tenantId)),
  );
}
