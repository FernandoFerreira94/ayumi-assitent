import { EmptyState } from "@/components/feedback/EmptyState";
import { BotaoLink } from "@/components/ui/Botao";

export default function NotFound() {
  return (
    <main className="mx-auto min-h-dvh max-w-[520px] pt-24">
      <EmptyState
        icon="compass"
        title="Não encontramos isto"
        description="O link pode estar quebrado ou o item foi apagado."
        action={
          <BotaoLink href="/agenda" className="btn-tint grid min-h-12 place-items-center rounded-2xl px-6 font-bold">
            Voltar para a agenda
          </BotaoLink>
        }
      />
    </main>
  );
}
