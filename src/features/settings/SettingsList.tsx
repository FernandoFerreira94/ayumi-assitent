import { IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { BlocoMiolo, GrupoAjustes, LinhaAjuste } from "./BlocosAjustes";
import { SECTIONS, type SectionKey } from "./sections";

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
 * Linha que abre uma seção. `status` resume o estado ("Conectado"); `todo` mostra o selo de pendência, para a
 * dona ver de longe o que ainda falta configurar. `id` é o alvo do tour.
 */
export function SettingsRow({ section, status, todo }: { section: SectionKey; status: string; todo?: string }) {
  const s = SECTIONS[section];
  return (
    <LinhaAjuste
      id={`ajuste-${section}`}
      href={s.href}
      bloco={
        <BlocoMiolo
          icon={s.icon}
          tint={s.tint}
          title={s.title}
          status={status}
          selo={todo ? <span className="mt-1 rounded-full bg-wait-bg px-2 py-0.5 text-xs font-bold text-wait">{todo}</span> : null}
        />
      }
    >
      <RowContent icon={s.icon} tint={s.tint} title={s.title} status={status} todo={todo} />
    </LinhaAjuste>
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
}: {
  icon: IconName;
  tint: Tint;
  title: string;
  status: string;
  todo?: string;
  chevron?: boolean;
  wrapStatus?: boolean;
}) {
  return (
    <>
      <IconTile name={icon} tint={tint} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold leading-tight">{title}</span>
        <span className={`block text-sm font-semibold text-muted ${wrapStatus ? "text-pretty" : "truncate"}`}>{status}</span>
      </span>
      {todo ? (
        <span className="shrink-0 rounded-full bg-wait-bg px-2.5 py-1 text-xs font-bold text-wait">{todo}</span>
      ) : null}
      {chevron ? (
        <svg
          viewBox="0 0 24 24"
          className="size-4 shrink-0 text-muted"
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
