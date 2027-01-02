"use client";

// O + da barra em Liquid Glass (prancha 7, Liquid Fab). Só a conta com a chave baixa este arquivo (React.lazy na TabBar).
// Primeiro: desliga a fusão entre vidros vizinhos antes de o kit desenhar
import "@/components/ui/vidro-motor";
import { GlassFab } from "@/components/liquid-glass/glass-fab";
import { Icon } from "@/components/ui/Icon";
import { useAcoes } from "./useAcoes";

/** Abre em leque o que mais se faz, de qualquer tela. */
export default function MaisAcoes() {
  const { acoes, folhas } = useAcoes();
  return (
    <>
      <GlassFab
        label="Criar"
        className="fab-barra"
        buttonClassName="tab-act"
        tint={0.9}
        actions={acoes.map((a) => ({ label: a.rotulo, icon: <Icon name={a.icone} size={20} />, onSelect: a.fazer }))}
      />
      {folhas}
    </>
  );
}
