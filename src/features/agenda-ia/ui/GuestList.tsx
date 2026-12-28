import { Cartao } from "@/components/ui/Cartao";
import { BotaoLink } from "@/components/ui/Botao";
import type { GuestWaiting } from "../view";

/** Quem não é cliente, a IA passou para a pessoa e ainda espera resposta. Vazia não aparece. */
export function GuestList({ guests }: { guests: GuestWaiting[] }) {
  if (!guests.length) return null;
  return (
    <Cartao aria-label="Esperando você" className="grid gap-3 rounded-[1.75rem] bg-surface px-4 py-4">
      <h2 className="font-bold">Esperando você</h2>
      <ul className="grid gap-3">
        {guests.map((g) => (
          <li key={g.id} className="flex min-w-0 flex-wrap items-center gap-3">
            <span className="min-w-0 flex-1">
              <b className="block">{g.phone}</b>
              <span className="block text-sm font-semibold text-muted">{g.when}</span>
            </span>
            <BotaoLink href={g.waUrl} target="_blank" rel="noopener noreferrer" className="btn-tint min-h-11 rounded-xl px-3 text-sm font-bold">
              Abrir no WhatsApp
            </BotaoLink>
          </li>
        ))}
      </ul>
    </Cartao>
  );
}
