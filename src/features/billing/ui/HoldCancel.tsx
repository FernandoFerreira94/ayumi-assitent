"use client";

// Arquivo à parte (React.lazy em quem usa): o motor de vidro só é baixado quando a folha de cancelar abre.
// Primeiro: desliga a fusão entre vidros vizinhos antes de o kit desenhar
import "@/components/ui/vidro-motor";
import { GlassHoldButton } from "@/components/liquid-glass/glass-hold-button";

/** Segurar cerca de um segundo confirma; quem não consegue segurar toca duas vezes. */
export default function HoldCancel({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  return (
    <GlassHoldButton
      onConfirm={onConfirm}
      disabled={busy}
      againLabel="Toque de novo para cancelar"
      fillClassName="bg-fail text-white"
      className="segurar-excluir"
    >
      {busy ? "Cancelando…" : "Segure para cancelar"}
    </GlassHoldButton>
  );
}
