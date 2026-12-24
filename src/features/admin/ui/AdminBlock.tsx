import type { ReactNode } from "react";
import { TileTitle, type IconName, type Tint } from "@/components/ui/Icon";

/** Lista de linhas dentro do bloco: os itens se separam por traço, nunca por cartão dentro de cartão. */
export const adminRows = "divide-y divide-line";
export const adminRow = "min-h-14 px-4 py-3";

/**
 * Bloco do painel do dono: um assunto, com cabeçalho, borda e fim visível. Tudo o que está dentro da borda
 * pertence ao título. `aside` fica à direita do título (contagem, situação ou ação).
 */
export function AdminBlock({
  id,
  title,
  icon,
  tint,
  hint,
  aside,
  footer,
  className = "",
  children,
}: {
  id: string;
  title: string;
  icon: IconName;
  tint: Tint;
  hint?: ReactNode;
  aside?: ReactNode;
  footer?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const titleId = `${id}-titulo`;
  return (
    <section
      id={id}
      aria-labelledby={titleId}
      className={`admin-block min-w-0 scroll-mt-20 self-start overflow-hidden rounded-3xl border border-[#d9d2ee] bg-surface [box-shadow:var(--card-shadow)] md:scroll-mt-4 ${className}`}
    >
      <div data-tint={tint} className="admin-block-head flex min-h-14 items-center justify-between gap-3 border-b border-line bg-[#f8f6fe] px-4 py-3">
        <div className="grid min-w-0 gap-0.5">
          <TileTitle as="h2" id={titleId} icon={icon} tint={tint} className="text-lg leading-tight">
            {title}
          </TileTitle>
          {hint ? <p className="pl-[42px] text-sm font-semibold text-muted">{hint}</p> : null}
        </div>
        {aside ? <div className="shrink-0">{aside}</div> : null}
      </div>
      {children}
      {footer ? <div className="border-t border-line px-4 py-3 text-sm font-semibold text-muted">{footer}</div> : null}
    </section>
  );
}

/** Corpo com respiro (texto, campos, botões). Depois de outra parte do bloco, ganha um traço em cima. */
export function AdminBlockBody({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`grid gap-3 border-line p-4 [&:not(:nth-child(2))]:border-t ${className}`}>{children}</div>;
}

const COUNT = { soft: "bg-soft text-primary-text", ok: "bg-ok-bg text-ok", wait: "bg-wait-bg text-wait" } as const;

/** Contagem no cabeçalho do bloco. */
export function AdminCount({ n, tone = "soft" }: { n: number; tone?: keyof typeof COUNT }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-sm font-bold tabular-nums ${COUNT[tone]}`}>{n}</span>;
}
