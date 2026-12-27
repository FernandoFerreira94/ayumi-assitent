# Task 4: Folha Últimas ações

**Files:**
- Create: `src/features/recent-actions/RecentActionsHost.tsx`, `RecentList.tsx`, `RecentRow.tsx`
- Modify: `src/app/(app)/layout.tsx` (host ao lado do `QuickBook`, em `Suspense`), `EditDetailsSheet.tsx` e `EditAppointmentSheet.tsx` (prop opcional `onSaved?: () => void`, chamada quando salva)
- Test: `tests/unit/recent-actions-ui.test.tsx`, `tests/e2e/ultimas-acoes.spec.ts`

**Interfaces**
- Consumes: `loadRecent`, `undoRecent` (Task 3); `RecentAction`; `NotifyAsk`; `updateStatus`; `openConversation(clientId, "")`; `warnSync`; `rescheduleNoticeToast`; `orOffline`.
- Produces:

```ts
export function openRecentActions(openId?: string): void; // evento "bubbly:ultimas-acoes"
export function RecentList(props: { items: RecentAction[]; readOnly: boolean; openId: string | null; onOpenRow: (id: string) => void; onChanged: () => void; expandable: boolean }): JSX.Element;
```

Comportamento:
- Abre buscando de novo; com `openId` que não veio na lista, ou sem `openId`, abre a primeira. Carregando = 3 `skel`; erro = o bloco do `AppointmentHistorySheet`; vazio = "Nada feito nos últimos 7 dias.".
- Cabeçalho por dia: "Hoje", "Ontem", "qui 24/12". Tempo: "agora", "há 2 min", "há 3 h", depois a hora.
- Uma linha aberta por vez (`aria-expanded` no botão da linha). Desfazer é outro botão, nunca dentro do primeiro.
- **Desfazer** sem `asks`: na hora, com "Desfazendo…" e todos os botões da linha travados. Com `asks`: `NotifyAsk` no lugar do miolo da linha, título "Desfazer: <título>?", texto "O cliente já recebeu uma mensagem sobre este horário. Ela não some do WhatsApp.", botão "Desfazer".
- Deu certo: a linha mostra `message`, "desfeito agora" e **Refazer** (se há `redoId`), a lista recarrega por baixo e a original sai dela. O anúncio vai por `role="status"` na linha, sem toast: com a folha aberta o toast não recebe toque. Erro: `notify.error(code)` e recarrega.
- Ações por situação: aberto = Editar, Remarcar, WhatsApp, Cancelar; `done` = Editar, WhatsApp; `cancelled` e `no_show` = WhatsApp. Sem telefone, sem WhatsApp. `readOnly` não mostra Desfazer nem ações.
- Editar e Remarcar são as folhas de hoje com `nested`; `onSaved` recarrega. Cancelar pergunta com `NotifyAsk danger` (mesmos textos do `AppointmentCard`; sem telefone ou no passado, sem a caixa) e chama `updateStatus(id, "cancelled", notify)`.
- Conferência: se `src/components/ui/Conferencia.tsx` (plano `claude/conferencia-acoes`) já estiver na main, Cancelar usa `conferirHorario` + `Conferencia`, com o selo, como no cartão, em vez de `NotifyAsk`. Desfazer nunca abre conferência; a pergunta de avisar continua dentro da linha.
- WhatsApp fecha a folha e abre a conversa.
- Biometria: se `src/features/native/lock.ts` já estiver na main, chame `confirmIdentity("Cancelar o horário")` antes de Cancelar e de Desfazer com `cancels`; inclua o arquivo na tabela do teste dela. Se não estiver, anote no PR para o plano de biometria incluir.
- Vidro: o grupo de ações usa `.grupo-vidro` e `ui/Vidro`, como o cartão; sem a chave, as classes `btn-glass action-tile`. Nenhuma peça nova de vidro.

- [ ] **Step 1: testes de tela que falham:** primeira linha aberta; `openId` abre a pedida; bloqueada mostra o motivo e nenhum botão Desfazer; `asks` não chama `undoRecent` antes de confirmar e manda `false` com a caixa intocada; sucesso troca para "Refazer" e chama com o `redoId`; dois cliques = uma chamada; cancelado só mostra WhatsApp; `readOnly` sem botões.
- [ ] **Step 2:** FAIL. **Step 3:** implementa. **Step 4:** `pnpm test tests/unit/recent-actions-ui.test.tsx` → PASS.
- [ ] **Step 5: e2e** (base: `historico-horario.spec.ts`; abra com `window.dispatchEvent(new CustomEvent("bubbly:ultimas-acoes"))`): marca Ana às 9h, abre a lista, "Marcou Ana Lima" em primeiro, Desfazer → "Agendamento de Ana cancelado", o horário some do calendário, Refazer → volta. Em 390 px e 1280 px, sem rolagem lateral. `pnpm test:e2e tests/e2e/ultimas-acoes.spec.ts --trace off` → PASS.
- [ ] **Step 6:** commit `feat(ultimas-acoes): folha com desfazer e ações`.
