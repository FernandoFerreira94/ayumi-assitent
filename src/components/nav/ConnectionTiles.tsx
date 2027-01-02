"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { ConnectionItem } from "./connections";
import { useTranslations } from "next-intl";

const STATE = { true: "ligado", false: "desligado", null: "verificando" } as const;

/**
 * Os 4 ícones das conexões sobrepostos como avatares, cada um num círculo cheio: verde (ligado), vermelho (desligado) ou cinza (verificando).
 * A cor não é o único sinal: o estado vai também no texto escondido e no title. Ícone branco sobre o círculo.
 * Cada um leva à seção de Ajustes dessa conexão.
 */
export function ConnectionTiles({ items, onNavigate }: { items: readonly ConnectionItem[]; onNavigate?: () => void }) {
  const t = useTranslations("menu");
  return (
    <ul className="conn-tiles">
      {items.map((i) => {
        const state = STATE[String(i.ok) as keyof typeof STATE];
        return (
          <li key={i.key}>
            <Link
              href={i.href}
              onClick={onNavigate}
              title={`${t(`conexoes.${i.key}`)}: ${t(`conexoes.${state}`)}`}
              data-state={state}
              className="conn-tile"
            >
              {/* Texto escondido (não aria-label): getByLabel("WhatsApp") do campo do cliente não pode casar com o ícone */}
              <span className="sr-only">
                {t(`conexoes.${i.key}`)}, {t(`conexoes.${state}`)}
              </span>
              <span aria-hidden="true">
                <Icon name={i.icon} size={22} />
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
