# Salão Empresa e agendamento online: plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tirar o menu 1/2/3 das respostas (Haiku lê tudo) e trazer a base de equipe para a main; os segmentos seguintes ganham plano detalhado próprio quando o anterior for mergeado.

**Architecture:** Parte A mexe só no fluxo de respostas do WhatsApp (`messaging/inbound.ts`, `ai-policy.ts`, `classify.ts`, `reminders/text.ts`): a IA classifica, o sistema aplica só "pedido" (cancelar e reagendar nunca mudam a agenda sozinhos, como hoje via `STATUS_FOR`). Parte B porta os commits A1–A7 da `claude/pagamentos-planos` para uma branch nova a partir da main, com migrations 0073–0076. Parte C é o roteiro dos segmentos 1–8, cada um com seu plano.

**Tech Stack:** Next.js (App Router), TypeScript, Drizzle + Postgres com RLS, pg-boss, Evolution/Baileys, `@anthropic-ai/sdk` (`claude-haiku-5-5`), Vitest, Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-02-salao-empresa-agendamento-online-design.md`

## Global Constraints

- Português do Brasil em código de UI, mensagens e commits. Mensagens à cliente diretas, sem tom "fofo".
- O sistema só informa; conversa pessoal nunca recebe resposta. Única conversa: confirmação e, ao reagendar, perguntar a preferência de data.
- Cancelar/reagendar pela cliente nunca cancelam nem movem o horário: viram `reschedule_requested` + aviso à dona (`pending-rules.STATUS_FOR`).
- IA aplica sozinha só com confiança ≥ 0,9 (`AI_MIN_CONFIDENCE`). Limites atuais de custo (`AI_MAX_READS_PER_QUESTION = 3`, `AI_MAX_REPLIES_24H = 3`, limite de IA por salão do #277) continuam.
- Migration nova só versionada, próxima livre **0073**, testada em banco `_test` descartável (`tests/db-guard.ts`); quem aplica no banco local é o Fernando. Nada em produção sem ok dele.
- `.env.local` aponta para produção: nunca rodar teste de banco sem o guard.
- e2e quem roda é o Fernando (porta 3100). O executor roda `pnpm test` e `pnpm typecheck`.
- Ao mudar ligação, tabela, job ou regra de um módulo, atualizar a ficha em `docs/modulos/`.
- Uma pessoa, um salão (sem apagar vínculos em migration).

## Review Focus

- Cliente responde "2" a um aviso antigo (com menu): o número continua valendo pela ordem gravada no texto enviado (`legacyOptions`).
- Haiku fora do ar, sem chave ou acima do limite do salão: a resposta cai na regra de palavras de hoje e, se ela não entender, aviso à dona; nunca silêncio total para uma resposta clara.
- Cliente manda "não vou conseguir, pode ser sábado?" (reagendar + preferência na mesma mensagem): marca o pedido, não pergunta de novo a data, e a dona recebe o aviso.
- Mensagem longa, áudio ou lista de assuntos depois do aviso: não vai para a IA e não recebe resposta (silêncio por padrão).
- Migration 0073 rodando em produção com alguém ligado a dois salões: falha com mensagem clara, não apaga nada.

---

## Parte A: respostas sem 1/2/3 (segmento 0a, um PR)

### Task A1: política da IA aplica confirmar, reagendar e cancelar como pedido

**Files:**
- Modify: `src/features/messaging/ai-policy.ts` (`planAiReply`)
- Test: `tests/unit/ai-policy.test.ts`

**Interfaces:**
- Produces: `planAiReply(ctx: AiContext, classify): Promise<AiPlan>` agora devolve `{ action: "apply", intent: "confirm" | "reschedule" | "cancel", sendAck }` com confiança ≥ 0,9. `late` e `other` seguem `silent` com aviso à dona. Novo campo opcional `AiVerdict.preference?: boolean` (a mensagem já traz dia/horário de preferência).

- [ ] **Step 1: Trocar os testes de hoje que esperam `silentToOwner("cancel")`/`("reschedule")` com 0,99 por:**

```ts
it("aplica reagendar e cancelar como pedido com certeza alta", async () => {
  expect(await planAiReply(ctx(), says({ intent: "reschedule", confidence: 0.95 }))).toEqual({ action: "apply", intent: "reschedule", sendAck: true });
  expect(await planAiReply(ctx(), says({ intent: "cancel", confidence: 0.9 }))).toEqual({ action: "apply", intent: "cancel", sendAck: true });
});
it("abaixo de 0,9 só avisa a dona com o palpite", async () => {
  expect(await planAiReply(ctx(), says({ intent: "cancel", confidence: 0.89 }))).toEqual(silentToOwner("cancel"));
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/ai-policy.test.ts` → FAIL nos dois testes novos.
- [ ] **Step 3:** Em `planAiReply`, aplicar qualquer `asIntent(verdict)` com `confidence >= AI_MIN_CONFIDENCE`; atualizar o comentário do topo (não é mais "só confirma").
- [ ] **Step 4:** Rodar de novo → PASS.
- [ ] **Step 5:** Commit `feat(whatsapp): IA aplica confirmar, reagendar e cancelar como pedido`.

### Task A2: classificador marca preferência de data

**Files:**
- Modify: `src/features/messaging/classify.ts` (`SYSTEM`, `parseVerdict`)
- Test: `tests/unit/classify-parse.test.ts` (novo; só `parseVerdict`, sem rede)

**Interfaces:**
- Consumes: `AiVerdict` da Task A1.
- Produces: `parseVerdict(raw: string): AiVerdict | null` aceita `{"intent":"reschedule","confidence":0.93,"preference":true}`; `preference` ausente ou não-booleano vira `false`.

- [ ] **Step 1: Teste**

```ts
expect(parseVerdict('{"intent":"reschedule","confidence":0.93,"preference":true}')).toEqual({ intent: "reschedule", confidence: 0.93, preference: true });
expect(parseVerdict('{"intent":"confirm","confidence":0.99}')).toEqual({ intent: "confirm", confidence: 0.99, preference: false });
expect(parseVerdict('{"intent":"reschedule","confidence":0.9,"preference":"sim"}')).toEqual({ intent: "reschedule", confidence: 0.9, preference: false });
```

- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** No `SYSTEM`, acrescentar: `preference: true se a cliente já diz um dia ou horário que prefere (ex.: "pode ser sábado?", "tem às 15h?"), senão false.` e o campo no exemplo de JSON. Parse do campo em `parseVerdict`. Manter `thinking: disabled` e `MAX_TOKENS = 100`.
- [ ] **Step 4:** Rodar → PASS. Commit `feat(whatsapp): IA indica se a cliente já sugeriu data`.

### Task A3: avisos sem menu e resposta de reagendar com pergunta de data

**Files:**
- Modify: `src/features/reminders/text.ts` (`OPTIONS`, `reminderBody`, `DEFAULT_REPLY.reschedule`)
- Modify: `src/features/messaging/booking-send.ts`, `reschedule-send.ts` (uso de `OPTIONS`)
- Modify: `src/features/reminders/MessagesForm.tsx` (textos de ajuda que citam 1/2/3, se houver)
- Test: `tests/unit/reminder-text.test.ts`, `tests/unit/booking-text.test.ts`, `tests/db/booking-first-reminder.test.ts`, `tests/db/reschedule-notice.test.ts`, `tests/db/nudge.test.ts`, `tests/e2e/mensagens.spec.ts`

**Interfaces:**
- Produces: `OPTIONS` deixa de existir; `reminderText`/`secondReminderText` terminam em `"Pode me confirmar?"` (ou na pergunta da dona) sem linhas numeradas. `DEFAULT_REPLY.reschedule = "Recebi seu pedido para remarcar o horário de {dia} às {hora}. Tem algum dia ou horário de preferência? Me diga aqui que eu verifico."`

- [ ] **Step 1:** Ajustar os testes: nenhum aviso contém `"Responda com o número"` nem `"1 - Confirmado"`; aviso de quem não confirmou termina em `"Pode me confirmar?"`; `replyText("reschedule", …)` padrão contém `"Tem algum dia ou horário de preferência?"`; texto salvo pela dona em `replyRescheduleTemplate` continua prevalecendo.
- [ ] **Step 2:** Rodar unit + db → FAIL.
- [ ] **Step 3:** Remover `OPTIONS` e seus usos; trocar o padrão de reagendar. Não mexer em `legacyOptions`/`BY_OPTION` (avisos já enviados).
- [ ] **Step 4:** `pnpm test` e `pnpm typecheck` → PASS. Avisar o Fernando para rodar `tests/e2e/mensagens.spec.ts`.
- [ ] **Step 5:** Atualizar `docs/modulos/whatsapp.md` e `docs/modulos/lembretes.md` (ordem da decisão, sem menu, pergunta de data). Commit `feat(lembretes): avisos sem menu numerado`.

### Task A4: Haiku primeiro, regra como reserva; preferência de data vai para a dona

**Files:**
- Modify: `src/features/messaging/inbound.ts:385-430` (decisão e o bloco "Cancelar ou remarcar só pelo número")
- Modify: `src/features/messaging/pending-rules.ts` (se a resposta guardada à noite precisar do novo texto)
- Test: `tests/db/whatsapp-inbound.test.ts`

**Interfaces:**
- Consumes: `planAiReply` (A1), `AiVerdict.preference` (A2), `replyText` (A3).
- Produces: comportamento; sem export novo.

Ordem da decisão:
1. `isOptionReply(text)` → regra de número (aviso antigo com menu).
2. IA ligada, dentro da janela e dos limites → `planAiReply`.
3. IA desligada, falhou (`classify` = null) ou fora do limite → `parseIntent` de hoje.
4. Sem entendimento → aviso à dona (como hoje).

Remover a trava "Cancelar ou remarcar só pelo número". Reagendar com `preference: true` → aplica o pedido, **não** manda a pergunta de data e marca aviso à dona. Mensagem seguinte da cliente com o horário já em `reschedule_requested` e dentro de `ANSWER_WINDOW_HOURS` do ack de reagendar → sem resposta automática, aviso à dona (`aiHandoffAt`), sem chamar a IA.

- [ ] **Step 1: Testes de banco (com o guard), um por caso:**
  - `"não vou conseguir ir"` + classify `{reschedule, 0.95}` → status `reschedule_requested`, ack enviado contém `"Tem algum dia ou horário de preferência?"`.
  - `"preciso cancelar"` + `{cancel, 0.95}` → `reschedule_requested`, ack de cancelar, horário **não** cancelado.
  - `"pode ser sábado à tarde?"` + `{reschedule, 0.93, preference: true}` → `reschedule_requested`, nenhum ack, `aiHandoffAt` preenchido.
  - Depois do ack de reagendar, `"sábado 14h"` → nenhum envio, `aiHandoffAt` preenchido, `classify` não chamado.
  - `classify` devolvendo `null` + `"confirmo"` → `confirmed` pela regra.
  - `"2"` respondendo a aviso com `"2 - Cancelar"` (legado) → pedido de cancelar.
- [ ] **Step 2:** `pnpm vitest run tests/db/whatsapp-inbound.test.ts` → os novos falham.
- [ ] **Step 3:** Implementar a ordem acima em `handleInbound`.
- [ ] **Step 4:** Rodar → PASS (inclusive os testes antigos de silêncio por padrão).
- [ ] **Step 5:** Commit `feat(whatsapp): Haiku lê as respostas, sem menu numerado`.

---

## Parte B: base de equipe portada (segmento 0, um PR)

### Task B1: conferência só de leitura em produção

- [ ] **Step 1:** Entregar ao Fernando a consulta (ele roda):

```sql
SELECT count(*) AS pessoas_com_2_saloes FROM (SELECT user_id FROM memberships GROUP BY user_id HAVING count(*) > 1) x;
SELECT count(*) AS vinculos_staff FROM memberships WHERE role = 'staff';
```

- [ ] **Step 2:** Se `pessoas_com_2_saloes > 0`, parar e levar os casos ao Fernando antes da Task B2.

### Task B2: portar A1–A7 com migrations 0073–0076

**Files:**
- Create: `src/db/migrations/0073_professionals.sql`, `0074_professional_schedule.sql`, `0075_team_invites.sql`, `0076_professional_calendar_fetched.sql` (conteúdo da branch antiga 0036, 0037, 0038, 0047)
- Modify: os arquivos tocados pelos commits `16f0691`, `89e86de`, `e92e028`, `b1c1e0b`, `ba21605`, `e164d5f`, `15bcf4a`
- Test: `tests/unit/team-access.test.ts` e os testes de banco que vieram com os commits

- [ ] **Step 1:** `git switch -c claude/equipe-base origin/main`; `git cherry-pick 16f0691` (e os seguintes, em ordem, um por vez). Pular o merge `7db2bd5`.
- [ ] **Step 2:** A cada cherry-pick: renomear a migration para o número novo, resolver conflitos favorecendo o código da main e reaplicando a intenção do commit; `pnpm typecheck`.
- [ ] **Step 3:** Na 0073, trocar o `DELETE FROM memberships …` por uma verificação que aborta com `RAISE EXCEPTION 'pessoa ligada a mais de um salão: resolver antes'` quando houver duplicado; manter o índice único e `staff → professional`.
- [ ] **Step 4:** Rodar as migrations no banco `_test` + `pnpm test` → PASS.
- [ ] **Step 5:** Commit por commit portado (mensagem original + "(portado da claude/pagamentos-planos)").

### Task B3: fechar o Bloco A

**Files:**
- Modify: agenda em "Todas" (furo do "fora do expediente", ver plano de 15/11 A8)
- Create: `tests/e2e/equipe.spec.ts`
- Modify: `docs/modulos/agenda.md`, `perfil-ajustes.md`, `plataforma.md`

- [ ] **Step 1:** Teste de unidade do "fora do expediente" com duas profissionais de horários diferentes em "Todas": horário fora para uma e dentro para outra não aparece como fora.
- [ ] **Step 2:** Corrigir; `pnpm test` → PASS.
- [ ] **Step 3:** `equipe.spec.ts`: dona convida, profissional entra, vê só a própria agenda. Fernando roda.
- [ ] **Step 4:** Push, PR rascunho, mostrar ao Fernando. Após o merge: fechar o #175 com link para o PR novo e apagar `claude/pagamentos-planos`.

---

## Parte C: roteiro dos segmentos seguintes (cada um com plano próprio)

Cada segmento começa com `superpowers:writing-plans` sobre a main já com o anterior mergeado. UI nova só depois de prancha HTML aprovada.

| Seg. | Entrega | Depende de | Prancha |
|---|---|---|---|
| 1 | Papéis (Gerente = `admin`), recorte por profissional nas consultas, vínculo (salário/parceria/aluguel), comissão, onde o dinheiro cai, campo de plano sem trava, tela Recursos do salão (`tenant_features`) | B | Recursos + folha da profissional (já na prancha da Gestão) |
| 2 | Página Gestão (Visão geral, Equipe, Relatórios, exportar PDF/CSV) + Meus números | 1 | `prancha-gestao.html` (aguardando ok) |
| 3 | Tipo de negócio e textos neutros; selo "em desenvolvimento" no site | — (alinhar com thread de mascotes/1º acesso) | sim |
| 4 | Link público: slug, página em `app.bubbly.app.br/s/<slug>` + redirecionamento do site, cadastro por telefone com código no WhatsApp, status `held` + `EXCLUDE` por profissional, aviso à profissional (push + WhatsApp) | 1 | sim |
| 5 | Mercado Pago OAuth (salão e profissional), Bricks (Pix/crédito/débito), webhook `x-signature` idempotente, expiração de `held`, estorno, cartão salvo, "Meu caixa" | 4 + **app do Bubbly no Mercado Pago (Fernando)** | sim |
| 6 | IA do WhatsApp do salão: 10 intenções, link fixo para agendar/remarcar, encaminhar à profissional | A, 4 | não |
| 7 | Lista de espera, NPS no 10º atendimento + convite ao Google para todas, anamnese com consentimento, aniversário | 4 | sim |
| 8 | Plano adicional Agenda automática (desenho próprio + eval) | 6 | sim |
