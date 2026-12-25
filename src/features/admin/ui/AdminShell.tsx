import { IconTile, type IconName, type Tint } from "@/components/ui/Icon";
import { countNeedsTeam } from "@/features/chamados/admin";
import { GlassSync } from "@/features/glass/GlassSync";
import { glassEnabled } from "@/features/glass/flag";
import { requireAdmin } from "../guard";
import { AdminNav } from "./AdminNav";

/** Casca das telas do painel (menu + título com o quadradinho da tela). Use só depois do requireAdmin, para não revelar o painel. */
export async function AdminShell({
  title,
  subtitle,
  icon,
  tint = "lavender",
  children,
}: {
  title: string;
  subtitle?: React.ReactNode;
  icon?: IconName;
  tint?: Tint;
  children: React.ReactNode;
}) {
  // Vidro só com a chave da conta (hoje, a do dono). Sem ela, `data-vidro` não existe e o visual é o de sempre.
  const glass = glassEnabled((await requireAdmin()).userId);
  return (
    <div data-vidro={glass || undefined} className="md:flex">
      <GlassSync on={glass} />
      <AdminNav supportUnread={await countNeedsTeam().catch(() => 0)} />
      <main className="mx-auto w-full min-w-0 max-w-[1200px] flex-1 px-4 pb-10 pt-4 md:px-8 md:pt-8">
        <header className="flex items-center gap-3 pb-5">
          {icon ? <IconTile name={icon} tint={tint} size="lg" /> : null}
          <div className="min-w-0">
            <h1 className="font-brand text-[28px] leading-tight tracking-[-0.01em] text-fg">{title}</h1>
            {subtitle ? <p className="text-sm font-semibold text-muted">{subtitle}</p> : null}
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}
