"use client";

// Peças da ficha do cliente no Liquid Glass. Só a conta com a chave baixa este arquivo (React.lazy em quem usa).
import { useEffect, useState } from "react";
// Primeiro: desliga a fusão entre vidros vizinhos antes de o kit desenhar
import "@/components/ui/vidro-motor";
import { GlassHoldButton } from "@/components/liquid-glass/glass-hold-button";
import { GlassMenu, GlassMenuContent, GlassMenuItem, GlassMenuTrigger } from "@/components/liquid-glass/glass-menu";
import { Icon } from "@/components/ui/Icon";

/** "Mais" da ficha: o vidro do botão cresce e vira a lista. */
export function ClientMenu({ onHistory, onEdit, onDelete }: { onHistory: () => void; onEdit: () => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false);

  // Dentro da folha o Esc chega primeiro a ela: pega antes (janela, na captura) e fecha só o menu
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      setOpen(false);
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [open]);

  return (
    <GlassMenu open={open} onOpenChange={setOpen}>
      <GlassMenuTrigger className="menu-mais">
        <Icon name="more" size={18} />
        Mais
      </GlassMenuTrigger>
      <GlassMenuContent side="top" align="end">
        <GlassMenuItem onClick={onHistory}>
          <Icon name="clock" size={18} />
          Histórico
        </GlassMenuItem>
        <GlassMenuItem onClick={onEdit}>
          <Icon name="pencil" size={18} />
          Editar
        </GlassMenuItem>
        <GlassMenuItem onClick={onDelete} className="text-fail">
          <Icon name="trash" size={18} />
          Excluir
        </GlassMenuItem>
      </GlassMenuContent>
    </GlassMenu>
  );
}

/** Segurar cerca de um segundo exclui; quem não consegue segurar toca duas vezes. */
export function HoldDelete({ busy, onConfirm }: { busy: boolean; onConfirm: () => void }) {
  return (
    <GlassHoldButton
      onConfirm={onConfirm}
      disabled={busy}
      againLabel="Toque de novo para excluir"
      fillClassName="bg-fail text-white"
      className="segurar-excluir"
    >
      {busy ? "Excluindo…" : "Segure para excluir"}
    </GlassHoldButton>
  );
}
