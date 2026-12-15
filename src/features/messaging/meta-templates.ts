import type { TemplateKey } from "./notice";
import { TEMPLATES, templateName } from "./templates";

export type MetaAccount = { tenantId: string; wabaId: string; phoneNumberId: string; token: string; graphVersion: string };

/** Corpo do `POST /{waba}/message_templates` de um modelo do catálogo. `allow_category_change` fica de fora de propósito. */
export function templatePayload(k: TemplateKey) {
  const t = TEMPLATES[k];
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
