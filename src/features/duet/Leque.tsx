"use client";

// As ações do + em leque. Só a conta com a chave baixa este arquivo (React.lazy na Barra): traz as folhas de criar junto.
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { useAcoes, type Acao } from "@/components/nav/useAcoes";
import { NewExpenseSheet } from "@/features/finance/NewExpenseSheet";
import { can, type Role } from "@/features/team/permissions";
import { todayStr } from "@/lib/dates";

export default function Leque({ role, aberto, fechar }: { role: Role; aberto: boolean; fechar: () => void }) {
  const { acoes, folhas } = useAcoes();
  const [despesa, setDespesa] = useState(false);
  const lista = useRef<HTMLDivElement>(null);
  const dinheiro = can(role, "finance.salon");
  const todas: Acao[] = dinheiro
    ? [...acoes, { id: "despesa", rotulo: "Lançar despesa", icone: "card", fazer: () => setDespesa(true) }]
    : acoes;

  useEffect(() => {
    if (!aberto) return;
    lista.current?.querySelector("button")?.focus({ preventScroll: true });
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") fechar();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aberto, fechar]);

  const hoje = todayStr();
  return (
    <>
      <div className="duet-veu" data-on={aberto || undefined} aria-hidden="true" onClick={fechar} />
      <div ref={lista} className="duet-leque" role="group" aria-label="Criar" data-on={aberto || undefined} inert={!aberto}>
        {todas.map((a, i) => (
          <button
            key={a.id}
            type="button"
            style={{ "--n": i } as React.CSSProperties}
            onClick={() => {
              fechar();
              a.fazer();
            }}
          >
            <Icon name={a.icone} size={20} />
            {a.rotulo}
          </button>
        ))}
      </div>
      {folhas}
      {dinheiro ? <NewExpenseSheet trigger={false} open={despesa} onOpenChange={setDespesa} date={hoje} today={hoje} /> : null}
    </>
  );
}
