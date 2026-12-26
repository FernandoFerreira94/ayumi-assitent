"use client";

import Link from "next/link";
import { lazy } from "react";
import { useGlass } from "@/features/glass/useGlass";
import { FAQ } from "./faq";
import { Reserva } from "@/components/ui/Reserva";

const FaqGlass = lazy(() => import("./FaqGlass").then((m) => ({ default: m.FaqGlass })));

/** Dúvidas comuns de Ajuda e suporte: uma pergunta por linha, a resposta abre embaixo. */
export function FaqList() {
  const lista = <Lista />;
  if (!useGlass()) return lista;
  return (
    <Reserva fallback={lista}>
      <FaqGlass />
    </Reserva>
  );
}

function Lista() {
  return (
    <div className="glass divide-y divide-line overflow-hidden rounded-[1.4rem]">
      {FAQ.map((f) => (
        <details key={f.q} className="group px-4">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 font-bold [&::-webkit-details-marker]:hidden">
            <span className="flex-1">{f.q}</span>
            <svg
              viewBox="0 0 24 24"
              className="size-4 shrink-0 text-muted transition-transform group-open:rotate-90"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M9 5l7 7-7 7" />
            </svg>
          </summary>
          <p className="pb-3 text-sm font-semibold text-muted">
            {f.a}{" "}
            {f.href ? (
              <Link
                href={f.href}
                className="inline-flex min-h-11 items-center font-bold text-primary-text underline"
              >
                {f.link}
              </Link>
            ) : null}
          </p>
        </details>
      ))}
    </div>
  );
}
