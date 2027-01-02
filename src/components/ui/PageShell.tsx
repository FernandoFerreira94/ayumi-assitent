import { Suspense } from "react";
import { BackButton } from "@/components/nav/BackButton";
import { HeaderMenu } from "@/components/nav/HeaderMenu";
import { NotificationBell } from "@/components/nav/NotificationBell";
import { SearchButton } from "@/components/nav/SearchButton";
import { InstallHeaderButton } from "@/features/install/InstallGuide";
import { RecentPillSlot } from "@/features/recent-actions/RecentPillSlot";
import { GrupoTopo } from "./GrupoTopo";
import { pageMainClass } from "./page-main";

/**
 * As 4 telas da barra de baixo (Painel, Calendário, Finanças, Clientes) são raiz: o avatar à esquerda abre o menu.
 * `back` marca todas as outras (abertas pelo menu ou por um atalho): a seta volta para onde a pessoa estava.
 * O sino fica sempre à direita.
 * Tablet e desktop: o menu lateral já mostra onde a pessoa está, então avatar e seta somem,
 * e o título vira 24 px alinhado à esquerda, com o subtítulo embaixo, como nas pranchas.
 * `backDesktop` mantém a seta também no tablet/desktop (seções de Ajustes: a lista não fica ao lado, então a seta é o caminho de volta).
 * `wide` é a moldura de 1280 px das telas em colunas; `wide="screen"` preenche o monitor comum (Painel).
 */
export function PageShell({
  title,
  subtitle,
  back = false,
  backHref,
  backDesktop = false,
  wide = false,
  children,
}: {
  title: string;
  subtitle?: string;
  back?: boolean;
  /** Para onde a seta leva quando a tela foi aberta direto (sem histórico no app). Padrão: a agenda. */
  backHref?: string;
  /** Seta visível também no tablet/desktop. */
  backDesktop?: boolean;
  wide?: boolean | "screen";
  children: React.ReactNode;
}) {
  return (
    <main className={pageMainClass(wide)}>
      <header className="topo-pagina grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-1 pb-3 pt-2 md:flex md:gap-3 md:px-0 md:pb-5 md:pt-0">
        <div className={`topo-lado flex justify-start ${back && backDesktop ? "" : "md:hidden"}`}>
          {back ? <BackButton fallback={backHref} /> : <HeaderMenu />}
        </div>
        <div className="flex min-w-0 flex-col text-center leading-tight md:flex-1 md:text-left">
          <h1 className={`text-[17px] font-bold md:text-2xl ${subtitle ? "truncate" : "line-clamp-2 md:line-clamp-1"}`}>{title}</h1>
          {subtitle ? <p className="truncate text-xs font-semibold text-muted md:text-sm">{subtitle}</p> : null}
        </div>
        <div className="topo-lado contents">
        <GrupoTopo>
          <SearchButton />
          <div data-tour="bell">
            <NotificationBell />
          </div>
          <InstallHeaderButton />
        </GrupoTopo>
        </div>
      </header>
      {children}
      <Suspense fallback={null}>
        <RecentPillSlot />
      </Suspense>
    </main>
  );
}
