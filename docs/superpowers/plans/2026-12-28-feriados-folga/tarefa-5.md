# Tarefa 5: Responder ao aviso e sino

**Files:** Create `src/features/holidays/HolidayAsk.tsx` · Modify `src/features/owner-notices/NoticeHost.tsx`, `core.ts` (`loadNotice`), `src/features/holidays/actions.ts`, `src/features/notifications/core.ts`, `src/components/nav/NotificationBell.tsx` · Test `tests/unit/holiday-ask.test.tsx`, `tests/unit/avisos.test.ts` (ou o arquivo que já testa `buildAvisos`), `tests/db/holiday-notice.test.ts`

**Interfaces**
- Consumes: aviso `holiday_off` (Tarefa 3), `setHolidayOpen` (Tarefa 2).
- Produces:
  - ação `answerHoliday(noticeId: string, open: boolean): Promise<ActionResult>`: confere permissão, chama `setHolidayOpen` e grava `answered_at`.
  - `loadNotice` devolve também `holiday: { date: string; name: string; clients: number; state: "off" | "open" | "past" } | null`.
  - `holidayAvisos(rows: { noticeId: string; date: string; name: string }[]): Aviso[]`, id `holiday-<data>`, ícone de calendário, tom `warning`, título "Sexta, 19/03, é feriado", texto "Está como folga. Manter ou abrir?", link `/agenda?aviso=<id>`.

- [ ] **Step 1: Testes que falham**
  - Diálogo: título "Dia de São José"; "Sexta, 19/03, está como folga. Ninguém consegue marcar nesse dia."; com clientes, "2 clientes já estavam marcados e continuam na agenda." e botões na ordem Manter folga, Abrir para atendimento.
  - Manter → `answerHoliday(id, false)`, toast "Folga mantida". Abrir → `(id, true)`, toast "Dia aberto para atendimento". Carregando desliga os dois; erro mantém o diálogo.
  - `state: "open"` → "Esse dia já está aberto para atendimento." e só "Fechar". `"past"` → "Esse feriado já passou." e só "Fechar".
  - Sino: aparece sem resposta; some depois de responder, de abrir por Ajustes e quando o dia chega; profissional e recepção não veem.
  - Aviso de outro estúdio → `NOT_FOUND`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3: Implementar.** `NoticeHost` só escolhe o conteúdo por `kind`; `HolidayAsk` desenha a pergunta. O sino lê `owner_notices` (`kind = 'holiday_off'`, `answered_at` null, `day` > hoje) junto da folga não aberta.
- [ ] **Step 4:** testes → PASS. e2e: abrir `/agenda?aviso=<id>`, tocar em Abrir e ver vagas no dia.
- [ ] **Step 5: Commit** `feat(feriados): manter ou abrir pelo aviso`
