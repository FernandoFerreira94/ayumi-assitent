"use client";

import { Drawer } from "vaul";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { Icon } from "@/components/ui/Icon";

/** Explicação detalhada de cada mensagem, para a tela de Mensagens ficar só com o essencial. */
const TOPICS = [
  {
    title: "Ativa ou desativada",
    text: "Cada mensagem tem o próprio liga/desliga. Desativada, a cliente não recebe aquela mensagem; o texto fica guardado para quando você ligar de novo.",
  },
  {
    title: "Agendamento",
    text: "Sai assim que você cria o agendamento e não pede resposta. Sinal, Pix, recibo e sessão do pacote entram sozinhos quando houver.",
  },
  {
    title: "1º e 2º aviso",
    text: "Um texto só para todas as clientes. O fim é do app: quem ainda não confirmou recebe “Pode me confirmar?” no fim, sem menu numerado; quem já confirmou recebe só o seu texto. Com os dois avisos desligados, ela recebe só a mensagem do agendamento.",
  },
  {
    title: "Remarcação",
    text: "Sai quando você muda o dia ou o horário (no arraste, depois do Desfazer). Se o horário novo já estiver na hora do 1º aviso, ele vale como o 1º aviso.",
  },
  {
    title: "Cancelamento",
    text: "Sai quando você cancela com “Avisar a cliente” ligado, depois do Desfazer. Se o que ela pagou virar crédito, uma linha avisa o valor.",
  },
  {
    title: "Respostas da cliente",
    text: "Quando ela responde ao aviso (confirmar, remarcar ou cancelar), recebe a resposta da aba correspondente; a de remarcar pergunta qual dia ou horário ela prefere. Conversa solta nunca recebe resposta automática.",
  },
  {
    title: "Sempre enviadas",
    text: "A dica para parar (responder SAIR), a resposta ao SAIR/VOLTAR e o código Pix copia e cola não podem ser desligados: são regras da lei e do banco.",
  },
  {
    title: "Leitura das respostas",
    text: "A IA lê o que a cliente responde ao aviso e entende se ela confirmou, quer remarcar ou cancelar. O horário nunca é cancelado nem mudado sozinho: você é avisada e decide. Para remarcar, a resposta pergunta o dia ou horário de preferência; se ela já disse qual, nada é enviado e você é avisada. Qualquer dúvida fica com você.",
  },
] as const;

const NOTES = [
  "{nome} segue a preferência “Nome” do topo: só o primeiro nome ou o nome do contato.",
  "{valor} só aparece se estiver no texto.",
  "{endereco} e {mapa} usam o endereço do Meu perfil; sem endereço, somem da mensagem.",
] as const;

export function MessagesHowItWorks() {
  const side = useSheetSide();
  return (
    <Drawer.Root direction={side} repositionInputs={false}>
      <Drawer.Trigger className="inline-flex min-h-11 items-center gap-1.5 justify-self-start rounded-full px-3 text-sm font-bold text-primary-text">
        <Icon name="compass" size={16} />
        Como funciona
      </Drawer.Trigger>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/30" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] rounded-t-3xl pt-4 outline-none",
            "sheet z-50 flex flex-col",
          )}
        >
          <SidePanelClose />
          <div className={SHEET_SCROLL}>
            <Drawer.Title className="pb-1 text-xl font-bold">Como funciona</Drawer.Title>
            <Drawer.Description className="pb-4 text-sm font-semibold text-muted">
              O Bubbly manda tudo sozinho pelo WhatsApp. Cancelar ou remarcar fica com você.
            </Drawer.Description>
            <ul className="grid gap-2 pb-4">
              {TOPICS.map((t) => (
                <li key={t.title} className="rounded-2xl bg-surface px-4 py-3">
                  <span className="block font-bold">{t.title}</span>
                  <span className="block text-sm font-semibold text-muted">{t.text}</span>
                </li>
              ))}
            </ul>
            <ul className="grid gap-1.5 rounded-2xl bg-soft px-4 py-3">
              {NOTES.map((n) => (
                <li key={n} className="flex gap-2 text-sm font-semibold">
                  <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />
                  {n}
                </li>
              ))}
            </ul>
          </div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
