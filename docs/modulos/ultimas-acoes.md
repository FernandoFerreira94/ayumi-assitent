# Últimas ações e desfazer

**Em linguagem simples:** cada pessoa vê o que ela mesma fez nos últimos dias (marcou, mudou, cancelou, recebeu...) e pode desfazer, refazer ou seguir para editar, remarcar, falar no WhatsApp ou cancelar.

**Finalidade:** corrigir um toque errado sem caçar o horário. Sem tabela nova: a lista é leitura do histórico e do extrato.

## Onde abre
- **Pílula** ("Marcou Ana") em toda tela com `PageShell`: `RecentPillSlot` (servidor) e `RecentPill`. Fica `PILL_MS` (5 min) depois da ação mais nova; tocada, não volta. Some em conta só para consulta, com folha, diálogo, teclado ou modo seleção abertos. Ela se atualiza pelo `revalidatePath` que toda ação já faz; se a consulta falhar, a tela segue sem ela.
- **Sino**, aba "O que eu fiz" (`RecentTab`, em `NotificationsSheet`): a linha abre no lugar, um card por vez, com as informações e as ações (`RecentRow` com `lugar="sino"`).
- **Busca** ("Últimas ações", `features/search/run-action.ts`).
- Folha única no layout `(app)`: `RecentActionsHost`; de fora, `openRecentActions(openId?)`.

## Arquivos (`features/recent-actions`)
- `rules.ts` (puro): junta as linhas em ações, título, motivo de bloqueio, se pergunta pelo aviso.
- `store.ts`: consultas (`loadRecentActions`, `findRawAction`, `busySpans`).
- `undo.ts`: `undoAction`, num savepoint, travando o salão (`lockTenant`) e depois a linha do horário.
- `actions.ts`: `loadRecent`, `previewRecent` e `undoRecent` (depois de gravar: Google e mensagem).
- `preview.ts`: `previewUndo` (o `undoAction` ensaiado e desfeito) e `undoSeen` (só grava se o selo do resumo ainda vale).
- `conferencia-texto.ts` (puro): linhas e frases do resumo.
- `RecentActionsHost`, `RecentTab`, `RecentList`, `RecentRow`: tela.

## De onde vem a lista
- `appointment_events` com `author_kind = 'staff'` e autor = a própria pessoa ([histórico](agenda/cartao-e-status.md)).
- `client_ledger`: pagamentos que ela marcou à mão (fora Mercado Pago, a baixa automática de concluir e anulações).
- Ação = linhas do mesmo horário com o mesmo `created_at`. O pagamento só se junta quando os eventos são todos `confirmed`; senão sai em linha própria. Mesmo instante e mesmo último tipo em vários horários = uma linha só ("Concluiu 4 atendimentos").
- Ids: `e:<evento>`, `p:<lançamento>` (pagamento), `r:<lançamento>` (refazer pagamento).
- Últimos `LIST_DAYS` (7) dias, até `LIST_MAX` (30). Só aparece o que ela ainda pode mexer (`agenda.edit`; pagamento, `payment.register`).
- Índices: `appointment_events_author` e `client_ledger_author` (migration `0171`).

## O que o Desfazer faz
| Ação | Desfazer |
| --- | --- |
| Marcou | Cancela (dinheiro pago segue a política de cancelamento, e a resposta diz para onde foi) |
| Mudou dia/hora ou passou de profissional | Volta ao horário e à agenda de antes, com a duração de hoje. Se o cliente não soube da mudança, a confirmação volta junto |
| Cancelou, confirmou, concluiu, marcou falta, reabriu | Volta a situação de antes |
| Recebeu pagamento | Anula só aquele lançamento; se ele tinha confirmado o horário, volta a aguardar |

- **Bloqueio do app:** quem cancela um horário pede `confirmIdentity`: o botão Cancelar da linha, o Desfazer de um agendamento (`cancels`) e o Refazer que cancela. Os outros Desfazer e Refazer não pedem, mesmo quando anulam pagamento. A biometria vem no último botão do resumo ([apps-loja.md](apps-loja.md)).
- **Refazer:** o resultado traz o id da ação nova, e tocar de novo desfaz o que o Desfazer gravou. Pagamento (`r:`) só se foi anulado por aqui, nada entrou no horário depois e o valor cabe no preço. Se o Desfazer não entrou no histórico, não há Refazer.
- **Aviso ao cliente:** o resumo só oferece a caixa quando marcou, mudou ou cancelou, o horário é futuro, há telefone e o cliente recebeu mensagem desde a ação. Quem pediu SAIR não recebe a oferta. Sem a caixa marcada, nada sai (quem já tinha recebido lembrete não recebe outro pelo horário devolvido). Pagamento nunca avisa.

## Resumo antes de agir
Todo Desfazer e Refazer abre a `Conferencia` (o mesmo resumo das ações do Calendário): cliente, serviço, quando, situação, valor e pago (antes riscado), o destino do dinheiro e o que sai no WhatsApp. Nada é gravado antes do último botão. Horário que mudou no meio responde `CHANGED` e o resumo recarrega. Na aba do sino o resumo aparece dentro do card (`ConferenciaNoLugar`), com Voltar; feito, o card vira a linha verde com Refazer e os erros aparecem nele.

## Quando não desfaz
| Texto na linha | Motivo (`BlockReason`) |
| --- | --- |
| Vários de uma vez | `batch`: ação em lote |
| Pedido já respondido | `answered`: aprovou ou recusou pedido do link; mudou um horário com pedido de troca (as preferências são apagadas); pagamento de pedido do link confirmado pelo sistema |
| Pagamento corrigido | `corrected`: pagamento já anulado junto com a volta para "aguardando" |
| Mais de 24 h | `expired` (`UNDO_WINDOW_MS`) |
| Mudou de novo depois | `changed`: outra mudança, outro pagamento ou anulação depois |
| Crédito já usado | `spent`: desfazer tiraria de cancelado ou falta e o cliente já gastou o crédito que aquele horário deu (saldo menor que o crédito). Só trava a lista |
| Horário já ocupado | `busy`: o horário de antes tem outro atendimento (só cancelado libera) ou bloqueio |

No toque, o servidor confere tudo de novo: `UNDO_STALE` (dois toques ou dois aparelhos: só um vale), `RECENT_UNDO_EXPIRED`, `SLOT_TAKEN`, `CREDIT_SPENT`, `FORBIDDEN`. Também recusa voltar para profissional desativada e anular dinheiro que já virou crédito.

## Cuidados
- Tipo novo em `EventKind`: precisa de verbo em `VERB` e ícone em `ICON`, e conferir `undoKind`, `blockReason`, `undoMessage` e se avisa (`SCHEDULE_KINDS`).
- Mensagem ao cliente nunca sai sem a caixa marcada.
- Função nova que grava horário entra em `tests/unit/change-author-sites.test.ts`; sem autor, não aparece na lista.
- E2E: a pílula fica desligada nos outros specs (`tests/e2e/sem-pilula.ts`).
- Limites conhecidos: Refazer "Concluiu" não baixa o estoque de novo; trocar o cliente de um horário aguardando não grava evento, então o "Marcou" antigo ainda cancela o horário do cliente novo.

## Ligações
[Agenda](agenda.md) (`setStatus`, `moveAppointment`, `setPayment`), [carteira](carteira.md) (`reversePayment`), [avisos e sino](avisos-push.md), [busca](busca.md), [Google](google.md).

## Testes
`tests/unit/recent-actions*.test.ts(x)`, `recent-pill.test.tsx`, `notifications-recent-tab.test.tsx`, `tests/db/recent-actions.test.ts`, `tests/db/recent-undo.test.ts` (resumo e selo), `tests/db/appointment-events.test.ts`, `tests/e2e/ultimas-acoes.spec.ts`.
- No Duet ([conversa.md](conversa.md)) não há pílula: o balão do mascote conta a ação com Desfazer, que abre o resumo dela.
