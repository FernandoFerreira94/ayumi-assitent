"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { falar } from "@/features/duet/mascote";
import { preparar } from "@/features/duet/mover";
import { buscarNovidades, lerNovas, novaVisita } from "./store";

const A_CADA_MS = 60_000;
/** Fora do app por mais que isso, a volta é outra visita: o "Novo" anda. */
const VISITA_MS = 30 * 60_000;

/**
 * Mantém as novidades em dia: ao abrir o app, ao voltar para ele e, com a conversa na tela, a cada minuto. Em outra
 * tela o mascote avisa uma vez por leva.
 */
export function AoVivo() {
  const router = useRouter();
  const naConversa = usePathname() === "/conversa";
  const tela = useRef(naConversa);
  useEffect(() => {
    tela.current = naConversa;
  }, [naConversa]);

  useEffect(() => {
    let saiu = 0;
    let primeira = true;
    const busca = async () => {
      const chegaram = await buscarNovidades();
      const novas = lerNovas();
      if (!tela.current && novas && (chegaram || primeira))
        falar({
          mood: "alert",
          texto: novas === 1 ? "1 novidade" : `${novas} novidades`,
          ms: 6000,
          acao: {
            rotulo: "Ver",
            fazer: () => {
              preparar("/conversa", "barra");
              router.push("/conversa");
            },
          },
        });
      primeira = false;
    };
    const mudou = () => {
      if (document.visibilityState !== "visible") return void (saiu = Date.now());
      if (saiu && Date.now() - saiu > VISITA_MS) {
        novaVisita();
        primeira = true;
      }
      void busca();
    };
    void busca();
    document.addEventListener("visibilitychange", mudou);
    return () => document.removeEventListener("visibilitychange", mudou);
  }, [router]);

  useEffect(() => {
    if (!naConversa) return;
    const t = setInterval(() => document.visibilityState === "visible" && void buscarNovidades(), A_CADA_MS);
    return () => clearInterval(t);
  }, [naConversa]);
  return null;
}
