"use client";

import Link from "next/link";
import { useIosStoreApp } from "@/features/install/useNativeShell";

type Tone = "info" | "warn" | "stop";

const PILL = "inline-flex min-h-11 items-center rounded-full bg-white px-3.5";
const TONES: Record<Tone, { box: string; link: string }> = {
  info: { box: "bg-soft", link: "text-primary-text underline-offset-2 hover:underline" },
  warn: { box: "bg-wait-bg text-wait", link: PILL },
  stop: { box: "bg-fail text-white", link: `${PILL} text-fail` },
};

/** Faixa de cima do app: uma frase e um link. Base do aviso de só consulta, do teste grátis e do saldo de mensagens. */
export function TopBanner({
  text,
  cta,
  href = "/ajustes/plano",
  tone = "info",
  iosStore,
}: {
  text: string;
  cta: string | null;
  href?: string;
  tone?: Tone;
  iosStore?: boolean;
}) {
  // No app do iPhone o link não convida a assinar nem a reativar
  const ios = useIosStoreApp(iosStore);
  return (
    <div
      role={tone === "stop" ? "alert" : "status"}
      className={`mx-3 mt-3 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl ${TONES[tone].box} px-4 py-2 text-sm font-bold md:mx-0 md:mt-0`}
    >
      <span>{text}</span>
      {cta ? (
        <Link href={href} className={TONES[tone].link}>
          {ios ? "Ver plano" : cta}
        </Link>
      ) : null}
    </div>
  );
}
