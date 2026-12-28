# Tarefa 3: reações nas ações

**Files**
- Modify: `src/components/brand/moods.ts`, `src/components/feedback/{toast.tsx,toast-sink.ts,GlassToasts.tsx}`, `src/features/search/{SearchHost,BuscaVidro}.tsx`, `src/features/appointments/{PaymentSheet,AppointmentCard}.tsx`, `src/features/recent-actions/RecentRow.tsx`, `docs/modulos/marca-ui.md`
- Test: `tests/unit/moods-reacao.test.tsx` (novo), `tests/unit/{busca-vidro,search-host}.test.tsx`

**Interfaces**
- Produces: `FeedbackMood = FeedbackKind | "recebeu" | "cancelou"`; `FEEDBACK_MOOD: Record<FeedbackMood, MascotMood>` com `recebeu: "estrela"`, `cancelou: "worried"`. `ToastPayload.mood?: FeedbackMood`. `notify.success` e `notify.undoable` ganham `mood?: FeedbackMood` como último argumento. `ToastKind` continua com os cinco tipos.

O agendar já mostra o mascote anotando com a folhinha (`MascotProgress`, `focused`): não muda, e sem objeto para não repetir a folha.

- [ ] **1. Testes que falham** em `moods-reacao.test.tsx`: com um sink falso (`setToastSink`), `notify.undoable("Pago", fn, undefined, "success", "recebeu")` entrega `kind: "success"` e `mood: "recebeu"`; sem o argumento, `mood` é `undefined`. `FEEDBACK_MOOD.error` continua `"sad"` e `.warning` `"alert"`. Nas duas buscas, sem resultado: o mascote recebe `mood="curioso"` e `objeto="lupa"` com a prévia, `thinking` sem ela.
- [ ] **2.** `pnpm vitest run tests/unit/moods-reacao.test.tsx tests/unit/busca-vidro.test.tsx tests/unit/search-host.test.tsx`: falha.
- [ ] **3.** Implementar. Avisos que passam `mood`:
  - `recebeu`: só `PaymentSheet` (linha ~115), quando `pick.choice` é `full` ou `deposit`; "Voltou para a pagar" fica sem. Concluir atendimento continua `success`: concluir não prova que o dinheiro entrou.
  - `cancelou`: `AppointmentCard` com `next === "cancelled"` (linha ~216) e `RecentRow` "Agendamento cancelado". "Faltou" segue como hoje.
- [ ] **4.** Rodar o passo 2: passa.
- [ ] **5.** Verificação final, uma vez, com a saída em arquivo: `pnpm typecheck`, `pnpm lint`, `pnpm test`; e2e `painel.spec.ts` e `perfil` em 390 e 1280.
- [ ] **6.** Prints do Painel em 390 e 1280 com a prévia ligada (9h, 23h, toque, dia concluído) para o PR.
- [ ] **7.** `marca-ui.md`: "aviso novo de dinheiro ou cancelamento passa `mood`". `graphify update .`.
- [ ] **8.** Commit `feat(avisos): mascote reage a pagamento, cancelamento e busca`.
