"use client";

import Link from "next/link";
import { Botao } from "@/components/ui/Botao";
import { Cartao } from "@/components/ui/Cartao";
import { Icon, type IconName } from "@/components/ui/Icon";
import { shareLink } from "@/lib/share-link";
import { segmentsLine, type ProfileCard } from "./profile-card";

const EDIT = "/ajustes/estabelecimento";
const soft = "inline-flex min-h-12 items-center justify-center rounded-full bg-soft px-6 font-bold text-primary-text";

/** O estabelecimento como o cliente vê. Compartilhar manda só o link: muita gente atende em casa. */
export function VisitCard({ card, canEdit }: { card: ProfileCard; canEdit: boolean }) {
  const { slug } = card;
  const segments = segmentsLine(card.segments);
  const rows: { icon: IconName; value: string | null; add?: string; href?: string }[] = [
    { icon: "phone", value: card.phone, add: "Adicionar telefone", href: EDIT },
    { icon: "map", value: card.address, add: "Adicionar endereço", href: `${EDIT}#endereco` },
    { icon: "external", value: card.instagram ? `@${card.instagram}` : null, add: "Adicionar Instagram", href: EDIT },
    { icon: "clock", value: card.hours.map((h) => `${h.days}, ${h.time}`).join(" · ") || null },
  ];
  const shown = rows.filter((r) => r.value || (canEdit && r.add));
  if (!canEdit && !segments && !shown.length && !slug) return null;

  return (
    <Cartao aria-label="Cartão de visita" className="glass grid gap-2 rounded-[1.75rem] p-5 [overflow-wrap:anywhere]">
      {segments ? <h2 className="text-[17px] font-bold leading-snug">{segments}</h2> : null}
      {shown.length ? (
        <ul className="grid">
          {shown.map((r) =>
            r.value ? (
              <li key={r.icon} className="flex items-start gap-3 py-1.5 font-semibold leading-snug">
                <Icon name={r.icon} size={18} className="mt-0.5 shrink-0 text-primary-text" />
                <span className="min-w-0">{r.value}</span>
              </li>
            ) : (
              <li key={r.icon}>
                <Link href={r.href!} className="flex min-h-11 items-center gap-3 font-bold text-primary-text">
                  <Icon name="plus" size={18} className="shrink-0" />
                  {r.add}
                </Link>
              </li>
            ),
          )}
        </ul>
      ) : null}
      {slug || canEdit ? (
        <div className="mt-2 flex gap-2.5">
          {slug ? (
            <Botao
              type="button"
              onClick={() => void shareLink(card.name, `${window.location.origin}/s/${slug}`)}
              className="btn-tint flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full px-5 font-bold"
            >
              <Icon name="share" size={18} />
              Compartilhar
            </Botao>
          ) : null}
          {canEdit ? (
            <Link href={EDIT} className={slug ? soft : `${soft} flex-1`}>
              {slug ? "Editar" : "Editar dados"}
            </Link>
          ) : null}
        </div>
      ) : null}
    </Cartao>
  );
}
