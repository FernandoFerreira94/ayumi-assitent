# Sino: card que abre e resolve

Feito em 28/12, em `features/notifications`. `AvisoCard.tsx` (um aberto por vez), `detail.ts` + `actions.loadAvisoDetail` (horário como está agora, buscado ao abrir), `acoes.ts` (botão principal e demais, por aviso e situação), `Remarcar.tsx`. Confirmar, aceitar, cancelar, recusar, remarcar e desfazer acontecem no card (pergunta com Voltar, aviso ao cliente desmarcado, erro no card). Conversa, Editar, Aprovar, Oferecer e "Outro dia" abrem a folha de sempre: `useSinoPausa.ts` esconde o `<dialog>` e reabre no mesmo card. Folha nova aberta pelo sino precisa avisar quando fecha. Abrir o card **não** marca como visto: só resolver, deslizar ou "Marcar como vista". Conta só para consulta vê sem ações.

Testes: `tests/unit/aviso-acoes.test.ts`, `aviso-card.test.tsx`, `tests/db/aviso-detail.test.ts`, `tests/e2e/sino-resolve.spec.ts`. Ficha do módulo: [WhatsApp](../whatsapp.md).

## Mensagem depois da confirmação (QA 28/12)
Se a cliente confirmou e depois escreveu algo além de cortesia (`replies.isCourtesy`), o aviso vira "confirmou e escreveu de novo" (âmbar) e o card mostra a última mensagem (`store.listUnread` → `followUp`).
