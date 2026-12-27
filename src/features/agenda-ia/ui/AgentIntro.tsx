import { Botao, BotaoLink } from "@/components/ui/Botao";
import { Cartao } from "@/components/ui/Cartao";
import { TileTitle } from "@/components/ui/Icon";

const DOES = [
  "Marca, remarca e cancela pelo WhatsApp, com horário livre de verdade.",
  "Responde preço, serviços, horários e endereço.",
  "Chama você quando o assunto é reclamação, dinheiro ou saúde.",
];

/** Quem não tem o pacote vê o que a IA faz. No app do iPhone, sem preço, botão ou convite. */
export function AgentIntro({ iosStore }: { iosStore: boolean }) {
  return (
    <Cartao aria-label="O que a IA faz" className="grid gap-3 rounded-[1.75rem] bg-surface px-5 py-4">
      <TileTitle icon="sparkles" tint="lavender" as="h2">
        A IA atende no WhatsApp
      </TileTitle>
      <ul className="grid gap-2 font-semibold">
        {DOES.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
      {iosStore ? null : (
        <BotaoLink href="/ajustes/plano" className="btn-tint min-h-13 rounded-2xl px-4 font-bold">
          Ver plano
        </BotaoLink>
      )}
    </Cartao>
  );
}
