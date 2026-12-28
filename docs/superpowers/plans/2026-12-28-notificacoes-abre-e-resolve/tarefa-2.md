# Tarefa 2: aba Avisos em accordion

**Files**
- Modify: `src/features/notifications/NotificationsSheet.tsx` (fica com o diálogo, abas e "Marcar todas"), `src/app/globals.css` (classes `.nt-*` da prancha), `src/features/appointments/EditAppointmentSheet.tsx` e `EditDetailsSheet.tsx` (prop nova), `src/features/messaging/ConversationHost.tsx`
- Create: `src/features/notifications/AvisoCard.tsx`, `src/features/notifications/Remarcar.tsx`, `src/features/notifications/useSinoPausa.ts`
- Test: `tests/unit/aviso-card.test.tsx`

**Consumes:** `loadAvisoDetail`, `avisoAcoes`, `avisoFatos` (tarefa 1); `updateStatus`, `rescheduleAppointment`, `loadRescheduleOptions`, `sendAppointmentMessageAction(id, "confirm")`, `refusePublicBookingAction`, `NotifyAsk`, `confirmIdentity`.

**Produces**
```ts
// useSinoPausa.ts: esconde o sino enquanto uma folha está aberta e o reabre como estava
export function useSinoPausa(ref: RefObject<HTMLDialogElement | null>): { pausar(): void; voltar(): void; pausado: RefObject<boolean> };
// as duas folhas de editar
onOpenChange?: (open: boolean) => void; // chamado em toda abertura e fechamento, salvar incluso
// ConversationHost.tsx
export const CONVERSATION_CLOSED = "bubbly:conversa-fechada"; // evento ao fechar a conversa
// Remarcar.tsx: até 4 horários livres, "Outro dia", caixa de avisar e o botão "Mudar para …"
export function Remarcar(p: { appointment: AppointmentView; onDone(texto: string): void; onBack(): void; onOutroDia(): void }): ReactNode;
```

**Decisões**
- O `onClose` do diálogo só volta para a aba Avisos e fecha os cards quando `pausado` é falso.
- `resolvidos: Map<Aviso["id"], { aviso: Aviso; texto: string; desfaz?: () => Promise<void> }>` no `NotificationsSheet`; a lista é `avisos` atuais mais os resolvidos no lugar em que estavam. Limpa ao fechar de verdade. O número do sino não conta os resolvidos.
- Um card aberto por vez; o corpo monta na primeira abertura e busca o detalhe com esqueleto. Cada card guarda o próprio detalhe. Depois de abrir, `scrollIntoView({ block: "nearest" })`.
- Desfazer depois de confirmar ou cancelar: `updateStatus` de volta à situação de antes. Remarcar: `rescheduleAppointment` com `isUndo`. Se o cliente foi avisado, não há Desfazer.
- `SLOT_RESERVED` ao remarcar abre "Outro dia" (`EditAppointmentSheet`), que já sabe perguntar. `CHANGED` mostra o erro e recarrega o detalhe.
- O gesto de deslizar vale só no cabeçalho do card. O `<Link>` do corpo de hoje sai; "Ver na agenda" e afins usam `router.push(aviso.href)` e fecham o sino.
- "Aceitar" pergunta no card antes de gravar, com o horário pedido e a caixa de avisar desmarcada (nenhuma mensagem sai sem a caixa), e chama `rescheduleAppointment` com esse horário.

- [ ] **1. Testes** (mocks como em `notifications-recent-tab.test.tsx`):
  - tocar abre (`aria-expanded="true"`), busca uma vez, e `markClientAvisoRead` não é chamado; abrir outro fecha o primeiro
  - "Confirmar horário": `updateStatus("a1","confirmed",false)` uma vez com toque duplo; aparece "Horário confirmado" e "Desfazer"
  - a linha "Horário confirmado" continua depois de `rerender` com `avisos={[]}`, e some ao fechar e reabrir
  - Cancelar: só chama `updateStatus` depois da pergunta e de `confirmIdentity`; caixa desmarcada manda `false`; identidade negada não chama
  - falha `CHANGED`: `role="alert"` no card e `loadAvisoDetail` chamado de novo
  - resposta atrasada do card A não aparece no B
  - Remarcar: escolhe "amanhã, 9h", botão vira "Mudar para amanhã, 9h" e chama `rescheduleAppointment` com o `seenStart` do detalhe
  - Aceitar: não grava no primeiro toque; na pergunta, sem marcar a caixa, `rescheduleAppointment` recebe `notifyClient` `false`
  - Editar: o diálogo fecha, e volta aberto no mesmo card quando a folha fecha
  - deslizar mais de 90 px no cabeçalho marca como visto; o mesmo gesto num botão do corpo não
  - conta só para consulta: informações sem botões
- [ ] **2. Rodar** `pnpm vitest run tests/unit/aviso-card.test.tsx`: falha.
- [ ] **3. Implementar.** Visual da prancha, coluna A. Botão principal `Botao` com `btn-tint`; grupo `grupo-vidro` (sem vidro: `btn-glass action-tile`, como em `RecentRow`).
- [ ] **4. Rodar** o arquivo, `notifications-recent-tab`, `waitlist-avisos` e `ajuda-catalogo`: passam. **Commit:** `feat(sino): avisos abrem e resolvem no card`.
