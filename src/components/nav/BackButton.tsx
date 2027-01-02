"use client";

import { usePathname, useRouter } from "next/navigation";
import { Dica } from "@/components/ui/Dica";
import { Botao } from "@/components/ui/Botao";
import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { voltarDuet } from "@/features/duet/mover";

/** Quantas telas a pessoa já abriu dentro do app nesta aba (fica na memória: some no reload, como o histórico do app). */
let inAppNavs = 0;

/** Conta as trocas de tela; montado uma vez no layout do app. */
export function NavHistory() {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    if (first.current) first.current = false;
    else inAppNavs++;
  }, [pathname]);
  return null;
}

/** Volta para onde a pessoa estava; aberta direto na tela (sem histórico no app), vai para `fallback`. */
export function voltar(router: Pick<ReturnType<typeof useRouter>, "back" | "push">, fallback = "/agenda") {
  if (inAppNavs > 0) voltarDuet(() => router.back());
  else voltarDuet(() => router.push(fallback), false);
}

/**
 * Seta de voltar das telas secundárias: volta para onde a pessoa estava, como no iPhone.
 * No PWA aberto direto na tela (sem histórico do app) cai em `fallback` (a agenda, ou a tela-mãe da seção).
 */
export function BackButton({ fallback = "/agenda" }: { fallback?: string }) {
  const t = useTranslations("comum");
  const router = useRouter();
  return (
    <Dica text={t("voltar")}>
      <Botao
        como="a"
        href={fallback}
        aria-label={t("voltar")}
        className="btn-glass grid size-11 shrink-0 place-content-center rounded-full"
        onClick={(e) => {
          e.preventDefault();
          voltar(router, fallback);
        }}
      >
        <svg
          viewBox="0 0 24 24"
          className="size-[22px]"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </Botao>
    </Dica>
  );
}
