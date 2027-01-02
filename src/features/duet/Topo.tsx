"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useState } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { initials } from "@/components/nav/AppMenu";
import { voltar } from "@/components/nav/BackButton";
import { Iniciais } from "@/components/ui/Iniciais";
import { NotificationsSheet } from "@/features/notifications/NotificationsSheet";
import type { Role } from "@/features/team/permissions";
import { useCasca } from "./casca";
import { calar, falar, repouso, tocarMascote, useMascote } from "./mascote";
import { abrirMenu, useMenu } from "./menu";
import { marcar } from "./mover";
import { ehRaiz } from "./rumo";
import { telaDe } from "./telas";

const traco = (d: string, w = 2.4) => (
  <svg viewBox="0 0 24 24" className="size-[22px]" fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

/**
 * Topo do Duet: menu (ou a seta), o mascote no centro com o balão embaixo, e avisos com a foto. Fica parado enquanto a
 * página anda por baixo. Só existe nas contas com a chave; no tablet e no desktop o CSS esconde.
 */
export function Topo({ role, userName }: { role: Role; userName: string | null }) {
  const pathname = usePathname();
  const router = useRouter();
  const { fala, pensando, vez } = useMascote();
  const { avisos, menu } = useCasca();
  const { aberto } = useMenu();
  const raiz = ehRaiz(pathname);
  const nome = menu?.userName ?? userName;

  // Cada tela chega com a cara dela. No layout effect: o Painel e a conversa dizem a própria fala logo depois
  useLayoutEffect(() => {
    const t = telaDe(pathname, role);
    repouso({ mood: t.mood, objeto: t.objeto });
    if (t.fala) falar({ mood: t.mood, objeto: t.objeto, texto: t.fala, ms: 2200 });
  }, [pathname, role]);

  return (
    <header className="duet-topo" aria-label="Topo">
      <div className="duet-nevoa" aria-hidden="true" />
      <button
        type="button"
        className="duet-vidro duet-redondo duet-esq"
        aria-label={raiz ? "Abrir menu" : "Voltar"}
        aria-expanded={raiz ? aberto : undefined}
        onClick={() => (raiz ? abrirMenu() : voltar(router, pathname.startsWith("/ajustes/") ? "/ajustes" : "/agenda"))}
      >
        {/* key: o desenho vira quando muda de menu para seta */}
        <span key={raiz ? "menu" : "volta"} className="duet-vira">
          {traco(raiz ? "M5 8h14M5 16h9" : "M15 5l-7 7 7 7")}
          {raiz && menu?.whatsapp === "other" ? <span className="duet-ponto" data-testid="menu-alerta" /> : null}
        </span>
      </button>

      <button
        type="button"
        className="duet-ilha"
        data-ocupado={pensando || undefined}
        aria-label={pathname === "/conversa" ? "Mexer com a Bubbly" : "Falar com a Bubbly"}
        onClick={() => {
          if (tocarMascote()) return;
          marcar(ehRaiz(pathname) ? "volta" : "sai");
          router.push("/conversa");
        }}
      >
        <span className="duet-aro" aria-hidden="true" />
        <Rosto key={pensando ? "pensa" : `${fala.mood}-${fala.objeto ?? ""}`} fala={pensando ? { mood: "thinking" } : fala} />
      </button>

      <div className="duet-balao" data-on={pensando || !!fala.texto || undefined}>
        <div role="status" className="contents">
          {pensando ? (
            <span className="duet-fala">
              <span className="sr-only">Pensando</span>
              <span className="duet-pontos" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </span>
          ) : fala.texto ? (
            <span key={vez} className="duet-fala" data-longa={(fala.texto.length > 30 || !!fala.detalhe) || undefined}>
              <span className="min-w-0">
                {fala.texto}
                {fala.detalhe ? <small>{fala.detalhe}</small> : null}
              </span>
              {fala.acao ? (
                <button
                  type="button"
                  data-ajuda=""
                  onClick={() => {
                    const { fazer } = fala.acao!;
                    calar();
                    fazer();
                  }}
                >
                  {fala.acao.rotulo}
                </button>
              ) : null}
            </span>
          ) : null}
        </div>
      </div>

      <div className="duet-vidro duet-dir">
        <NotificationsSheet avisos={avisos} />
        <Link href="/perfil" aria-label="Meu perfil" data-origem="" className="duet-foto">
          <Iniciais>{initials(nome)}</Iniciais>
        </Link>
      </div>
    </header>
  );
}

function Rosto({ fala }: { fala: Pick<ReturnType<typeof useMascote>["fala"], "mood" | "objeto" | "weather"> }) {
  // O enfeite de data comemorativa só depois de montar: no servidor a data pode ser outra
  const [pronto, setPronto] = useState(false);
  useEffect(() => void Promise.resolve().then(() => setPronto(true)), []);
  return (
    <span className="duet-rosto">
      <Mascot size={54} mood={fala.mood} objeto={fala.objeto} weather={fala.weather} season={pronto ? undefined : null} idle={fala.mood === "neutral" || fala.mood === "happy"} />
    </span>
  );
}
