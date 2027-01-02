import { IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import Link from "next/link";
import { GrupoAjustes } from "./BlocosAjustes";
import type { Tone } from "./connection-status";
import { SECTIONS, type SectionKey } from "./sections";
import { useTranslations } from "next-intl";

/** Grupo da lista de Ajustes: título pequeno em cima e as linhas num cartão de vidro, como no iPhone. */
export function SettingsGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="mt-7 grid gap-2 first:mt-0">
      <h2 className="px-3 text-xs font-bold uppercase tracking-wide text-muted">{title}</h2>
      <GrupoAjustes label={title}>{children}</GrupoAjustes>
    </section>
  );
}

/**
 * Linha solta que abre uma seção. `status` resume o estado ("Conectado"); `todo` escreve a pendência no lugar dele,
 * em âmbar. `id` é o alvo do tour.
 */
export function SettingsRow({ section, status, todo }: { section: SectionKey; status: string; todo?: string }) {
  const t = useTranslations("ajustes");
  const s = SECTIONS[section];
  return (
    <li>
      <Link id={`ajuste-${section}`} href={s.href} className="linha-solta">
        <RowContent grande icon={s.icon} tint={s.tint} title={t(`secoes.${section}`)} status={todo ?? status} tone={todo ? "warn" : undefined} />
      </Link>
    </li>
  );
}

/**
 * Miolo de uma linha de Ajustes. `chevron={false}` quando a linha não abre nada; `wrapStatus` quando o resumo é uma
 * instrução que não pode ser cortada.
 */
export function RowContent({
  icon,
  tint,
  title,
  status,
  todo,
  chevron = true,
  wrapStatus = false,
  grande = false,
  tone,
  aberta,
}: {
  icon: IconName;
  tint: Tint;
  title: string;
  status: string;
  todo?: string;
  chevron?: boolean;
  wrapStatus?: boolean;
  /** Linha solta das abas: ícone e nome maiores, texto inteiro. */
  grande?: boolean;
  /** "warn" pinta o estado de âmbar; `data-tone` diz o estado para os testes. */
  tone?: Tone;
  /** Linha que abre ali mesmo: a seta gira. */
  aberta?: boolean;
}) {
  return (
    <>
      <IconTile name={icon} tint={tint} size={grande ? "lg" : "md"} />
      <span className="min-w-0 flex-1">
        <span className={`block font-bold leading-tight ${grande ? "text-[17px]" : "truncate"}`}>{title}</span>
        <span
          data-tone={tone}
          className={`block text-sm font-semibold ${tone === "warn" ? "text-wait" : "text-muted"} ${grande ? "" : wrapStatus ? "text-pretty" : "truncate"}`}
        >
          {status}
        </span>
      </span>
      {todo ? (
        <span className="shrink-0 rounded-full bg-wait-bg px-2.5 py-1 text-xs font-bold text-wait">{todo}</span>
      ) : null}
      {chevron ? (
        <svg
          viewBox="0 0 24 24"
          className={`size-4 shrink-0 text-muted transition-transform duration-300 ease-out motion-reduce:transition-none ${aberta ? "rotate-90" : ""}`}
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M9 5l7 7-7 7" />
        </svg>
      ) : null}
    </>
  );
}
