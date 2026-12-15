import { Icon } from "@/components/ui/Icon";
import { serviceNames } from "./rules";
import type { PromotionView, TemplateView } from "./views";

/** "Do salão" na visão da profissional: só consulta, sem preço e sem botão (o preço nem sai do servidor). */
export function SalonOffers({ templates, promotions }: { templates: TemplateView[]; promotions: PromotionView[] }) {
  const items = [
    ...templates.map((t) => ({
      id: t.id,
      icon: "ticket" as const,
      title: t.name,
      sub: `${t.sessionsTotal} ${t.sessionsTotal === 1 ? "sessão" : "sessões"} · ${serviceNames(t.services.map((s) => s.name))}`,
      tag: t.scopeLabel,
    })),
    ...promotions.map((p) => ({
      id: p.id,
      icon: "percent" as const,
      title: p.name ?? p.offer,
      sub: p.offer,
      tag: p.scopeLabel,
    })),
  ];
  return (
    <section aria-label="Do salão" className="glass grid gap-3 rounded-[1.75rem] p-5">
      <h2 className="text-lg font-bold">Do salão</h2>
      {items.length === 0 ? (
        <p className="text-sm font-semibold text-muted">Nenhuma oferta do salão valendo para você.</p>
      ) : (
        <ul className="grid gap-2">
          {items.map((o) => (
            <li key={o.id} aria-label={o.title} className="flex items-start gap-3 rounded-2xl bg-soft px-4 py-3">
              <Icon name={o.icon} size={18} className="mt-0.5 shrink-0 text-primary-text" />
              <span className="min-w-0 flex-1">
                <span className="block font-bold">{o.title}</span>
                <span className="block text-sm font-semibold text-muted">{o.sub}</span>
              </span>
              <span className="shrink-0 rounded-full bg-surface px-2.5 py-1 text-xs font-bold">{o.tag}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
