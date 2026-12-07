import Link from "next/link";
import { Icon, tintColor } from "@/components/ui/Icon";
import type { ConnectionItem } from "./connections";

const STATE = { true: "ligado", false: "desligado", null: "verificando" } as const;

/**
 * Os 4 ícones das conexões lado a lado, soltos, cada um com um selo ✓ verde (ligado) ou ✕ vermelho (desligado).
 * Sem fundo nem cartão (ícones soltos), ícone na cor da conexão; sem texto à vista: o nome e o estado vão em texto escondido e no title.
 * Cada um leva à seção de Ajustes dessa conexão.
 */
export function ConnectionTiles({ items, onNavigate }: { items: readonly ConnectionItem[]; onNavigate?: () => void }) {
  return (
    <ul className="conn-tiles">
      {items.map((i) => {
        const state = STATE[String(i.ok) as keyof typeof STATE];
        return (
          <li key={i.key}>
            <Link
              href={i.href}
              onClick={onNavigate}
              title={`${i.label}: ${state}`}
              data-state={state}
              className="conn-tile"
            >
              {/* Texto escondido (não aria-label): getByLabel("WhatsApp") do campo do cliente não pode casar com o ícone */}
              <span className="sr-only">
                {i.label}, {state}
              </span>
              <span aria-hidden="true" style={{ color: tintColor(i.tint) }}>
                <Icon name={i.icon} size={22} />
              </span>
              {i.ok === null ? null : (
                <span aria-hidden="true" className={`conn-dot ${i.ok ? "conn-dot-on" : "conn-dot-off"}`}>
                  <Icon name={i.ok ? "check" : "close"} size={9} />
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
