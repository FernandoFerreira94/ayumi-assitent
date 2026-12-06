import Link from "next/link";
import { Icon, tintColor } from "@/components/ui/Icon";
import type { ConnectionItem } from "./connections";

const STATE = { true: "ligado", false: "desligado", null: "verificando" } as const;

/**
 * Os 4 ícones das conexões lado a lado, bem juntos, cada um com um selo ✓ verde (ligado) ou ✕ vermelho (desligado).
 * Fundo branco, ícone na cor da conexão; sem texto: o nome e o estado vão no aria-label e no title.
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
              aria-label={`${i.label}: ${state}`}
              title={`${i.label}: ${state}`}
              data-state={state}
              className="conn-tile"
            >
              <span style={{ color: tintColor(i.tint) }}>
                <Icon name={i.icon} size={16} />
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
