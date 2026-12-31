"use client";

import { LinkButton, PrimaryButton, Fine } from "@/features/onboarding/EntryScreen";

type Item = { yes: boolean; text: React.ReactNode };

const ITEMS: Record<"entry" | "request", Item[]> = {
  entry: [
    {
      yes: true,
      text: (
        <>
          O salão vê <b>nome e telefone</b> só de quem você escolher
        </>
      ),
    },
    { yes: true, text: "Você pode parar de compartilhar quando quiser, em Meu perfil" },
    {
      yes: false,
      text: (
        <>
          O salão <b>não</b> vê seus outros contatos, fotos ou conversas
        </>
      ),
    },
  ],
  request: [
    { yes: true, text: "Só nome e telefone de quem você marcar" },
    { yes: false, text: "Fotos, conversas e outros contatos ficam com você" },
  ],
};

/**
 * Miolo do convite para a profissional trazer os clientes dela (primeiro acesso e pedido da dona). O título fica com
 * quem mostra: tela da entrada ou folha em Clientes.
 */
export function BringClientsCard({
  mode,
  onPick,
  onSkip,
}: {
  mode: "entry" | "request";
  onPick: () => void;
  onSkip: () => void;
}) {
  return (
    <div className="grid w-full gap-3">
      <ul className={`grid gap-3 text-left ${mode === "entry" ? "" : "glass rounded-[1.75rem] p-4"}`}>
        {ITEMS[mode].map((item, i) => (
          <li key={i} className="flex gap-3 text-sm font-semibold leading-snug">
            <span
              aria-hidden="true"
              className={`grid size-6 shrink-0 place-content-center rounded-full text-xs font-bold ${
                item.yes ? "bg-ok-bg text-ok" : "bg-soft text-muted"
              }`}
            >
              {item.yes ? "✓" : "✕"}
            </span>
            <span>{item.text}</span>
          </li>
        ))}
      </ul>
      <div className="grid gap-1">
        <PrimaryButton onClick={onPick}>Escolher contatos</PrimaryButton>
        <LinkButton data-ajuda="" onClick={onSkip}>{mode === "entry" ? "Agora não" : "Recusar"}</LinkButton>
        {mode === "entry" ? <Fine>Os clientes que você trouxer passam a fazer parte do cadastro do salão.</Fine> : null}
      </div>
    </div>
  );
}
