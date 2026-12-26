"use client";

import Link from "next/link";
import { Botao } from "@/components/ui/Botao";
import { useEffect, useState } from "react";
import { Sheet } from "./Sheet";
import { loadMetaSdk, openEmbeddedSignup, type SignupConfig, type SignupResult } from "./embedded-signup";

const POINTS = [
  ["Você continua usando o app", " no celular, com o mesmo número."],
  ["Os avisos automáticos começam a sair", " assim que a Meta aprovar os textos."],
  ["Listas de transmissão param de enviar.", " Você ainda consegue ver as antigas."],
  ["Abra o app toda semana.", " Com cerca de 14 dias sem uso, a Meta desconecta o número."],
] as const;

/** Tela 2: o que muda, antes de abrir a janela da Meta. */
export function ConnectSheet({
  open,
  signup,
  busy,
  onClose,
  onSignup,
}: {
  open: boolean;
  signup: SignupConfig;
  busy: boolean;
  onClose: () => void;
  onSignup: (result: SignupResult | null) => void;
}) {
  const [sdk, setSdk] = useState<"loading" | "ready" | "failed">("loading");

  // O SDK carrega enquanto a dona lê: a janela precisa abrir no próprio clique
  useEffect(() => {
    if (!open) return;
    loadMetaSdk(signup).then(
      () => setSdk("ready"),
      () => setSdk("failed"),
    );
  }, [open, signup]);

  return (
    <Sheet
      open={open}
      title="O que muda no seu WhatsApp"
      onClose={onClose}
      actions={
        <>
          <Botao
            type="button"
            className="btn-tint min-h-13 rounded-full px-5 font-bold disabled:opacity-60"
            disabled={sdk !== "ready" || busy}
            aria-busy={busy}
            onClick={() => void openEmbeddedSignup(signup).then(onSignup)}
          >
            {busy ? "Conectando…" : "Continuar na Meta"}
          </Botao>
          <Link
            href="/ajustes/mensagens"
            className="flex min-h-11 items-center justify-center rounded-full px-5 font-bold text-primary-text"
          >
            Revisar mensagens
          </Link>
        </>
      }
    >
      <ul className="grid gap-3">
        {POINTS.map(([strong, rest]) => (
          <li key={strong} className="text-muted">
            <strong className="text-ink">{strong}</strong>
            {rest}
          </li>
        ))}
      </ul>
      {sdk === "failed" ? (
        <p role="alert" className="font-semibold text-fail">
          Não deu para carregar a janela da Meta. Confira a internet ou o bloqueador de anúncios e abra esta tela de novo.
        </p>
      ) : null}
    </Sheet>
  );
}
