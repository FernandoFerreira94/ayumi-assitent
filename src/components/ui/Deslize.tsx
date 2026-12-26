"use client";

import { lazy } from "react";
import { Reserva } from "@/components/ui/Reserva";

const Slide = lazy(() =>
  // O motor primeiro: desliga a fusão entre vidros vizinhos antes de o kit desenhar
  import("./vidro-motor")
    .then(() => import("@/components/liquid-glass/glass-slide-to-confirm"))
    .then((m) => ({ default: m.GlassSlideToConfirm })),
);

/**
 * Deslizar até o fim para confirmar o que não tem volta (prancha 14). `onConfirm` devolve false quando não deu certo
 * (o aviso é de quem chama): a bolinha volta. Só use em tela que já conferiu `useGlass()`.
 */
export function Deslize({
  children,
  andamento,
  pronto,
  disabled = false,
  onConfirm,
}: {
  children: string;
  andamento: string;
  pronto: string;
  disabled?: boolean;
  onConfirm: () => Promise<boolean>;
}) {
  return (
    // Sem o no-drag, a folha viria junto com o dedo
    <div data-vaul-no-drag="" className="min-h-14">
      <Reserva fallback={null}>
        <Slide
          size="lg"
          disabled={disabled}
          pendingLabel={andamento}
          successLabel={pronto}
          errorLabel="Não deu. Deslize de novo"
          className="deslize-vidro"
          fillClassName="bg-primary text-on-primary"
          onConfirm={async () => {
            if (!(await onConfirm())) throw new Error("não confirmou");
          }}
        >
          {children}
        </Slide>
      </Reserva>
    </div>
  );
}
