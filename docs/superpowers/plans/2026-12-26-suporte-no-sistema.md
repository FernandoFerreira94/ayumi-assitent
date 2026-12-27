# Suporte respondido dentro do sistema · plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** chamado de quem tem acesso ao sistema é respondido só no sistema; o WhatsApp avisa e consulta; o Admin conclui com nota.

**Architecture:** uma coluna nova, `support_tickets.in_app`, decide o canal na criação do chamado. A fila do WhatsApp (`outbox.ts`) e a entrada de mensagens (`whatsapp.ts`, `bolha/handle.ts`) leem essa marca: com ela, sai só o aviso com link e nada que chega é gravado. O lembrete de 24 h é uma mensagem do chamado (`wa_kind = 'nudge'`) na mesma fila.

**Tech Stack:** Next.js 16, Drizzle com SQL direto, PostgreSQL com RLS, pg-boss, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-26-suporte-no-sistema-design.md`

## Global Constraints

- Partir de `origin/main` (492749db ou mais novo), branch `claude/suporte-no-sistema`. Um PR só, rascunho. Execução e revisão em Sonnet.
- Merge, deploy e migration em produção só com OK direto do Fernando.
- Antes de codar: `AGENTS.md`, `docs/modulos/suporte.md`, `docs/modulos/bolha.md`; antes de tela, `docs/regras-ui.md`.
- Migration: usar o próximo número livre na hora (hoje `0172`; conferir `origin/main` e os PRs abertos).
- Teste de banco só no Postgres local, com `DATABASE_URL` de teste (`assertTestDatabase`). Nunca em produção.
- Telas: português, alvos de toque de 44 px, cor só por token, e os dois visuais (com e sem a chave do vidro).
- Push e log: só número e situação. Nunca nome, telefone, título ou texto da conversa.
- O telefone comercial nunca preenche `opened_by`.
- Quem não tem acesso ao sistema (`in_app = false`) mantém textos e comportamento de hoje, sem exceção.
- `pnpm eval:suporte` gasta API: só com OK do Fernando.

## Review Focus

1. Pergunta sem resposta há dias e a pessoa puxa outro assunto no WhatsApp: a conversa segue normal, sem o link repetido a cada mensagem (Tarefa 3).
2. A pessoa escreve no WhatsApp e ignora o link: o chamado ainda encerra em 7 dias (Tarefa 5).
3. A pessoa respondeu no sistema com o lembrete ainda na fila: ele não sai (Tarefa 5).
4. Profissional sem login ou salão encerrado: recebe a resposta inteira no WhatsApp, nunca um link que não abre (Tarefas 1 e 2).
5. Recepção escreve do telefone comercial: não vira dona comprovada nem vê o título de chamado aberto pelo app (Tarefa 1).

---

### Task 1: Quem responde no sistema

**Files:**
- Create: `src/db/migrations/0172_ticket_in_app.sql`, `src/features/chamados/access.ts`
- Modify: `src/features/chamados/core.ts` (`loginPhone`, `openTicket`), `src/features/chamados/whatsapp.ts` (`loginByPhone` sai; `createTicket`, `linkPhoneTickets`, `toTicket`, `forPhone`)
- Test: `tests/db/chamados-access.test.ts` (novo), `tests/db/chamados-core.test.ts`, `tests/db/chamados-whatsapp.test.ts`, `tests/db/chamados-schema.test.ts`

**Interfaces — Produces:**
- `access.ts`: `phoneAccess(db: Pick<Tx, "execute">, tenantId: string, key: string): Promise<{ openedBy: string | null; inApp: boolean }>`
- `access.ts`: `inAppSql(alias: "support_tickets" | "t" | "s"): SQL<boolean>` = `in_app` do chamado e o salão dele sem `closed_at`. As consultas de hoje usam os três nomes.
- `PhoneTicket` ganha `inApp: boolean`.
- `wa_kind` aceita `'nudge'`.

- [ ] **Step 1: Escrever os testes que falham**

`chamados-access.test.ts`, um salão com dona, profissional com login, profissional sem login e telefone comercial:

```ts
expect(await phoneAccess(db, t, key(profissionalComLogin))).toEqual({ openedBy: proUser, inApp: true });
expect(await phoneAccess(db, t, key(profissionalSemLogin))).toEqual({ openedBy: null, inApp: false });
expect(await phoneAccess(db, t, key(comercial))).toEqual({ openedBy: null, inApp: true });
expect(await phoneAccess(db, t, key(contatoComEmailConfirmado))).toEqual({ openedBy: null, inApp: true });
expect(await phoneAccess(db, t, key(desconhecido))).toEqual({ openedBy: null, inApp: false });
// Cadastro de profissional ligado ao login da dona: o telefone do cadastro não prova que é ela
expect(await phoneAccess(db, t, key(cadastroDaDona))).toEqual({ openedBy: null, inApp: true });
// Chamado aberto pelo telefone comercial
expect(await isProvenOwner(t, { openedBy: null, phone: comercial })).toBe(false);
```

`chamados-core.test.ts`: `loginPhone` devolve, nesta ordem, `memberships.phone_e164`, o telefone do cadastro da profissional do login e, só com `role = 'owner'`, `tenants.business_phone`; gerente sem telefone devolve `null`. `openTicket` grava `in_app = true`.

`chamados-whatsapp.test.ts`: profissional com login abre pelo WhatsApp e `getTicket` com o `Viewer` dela acha o chamado; `linkPhoneTickets` preenche `in_app` e `opened_by`; em `forPhone`, chamado `source = 'app'` vem com o título `"Chamado aberto pelo sistema"`; salão com `closed_at` vem com `inApp: false`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `pnpm vitest run tests/db/chamados-access.test.ts tests/db/chamados-core.test.ts tests/db/chamados-whatsapp.test.ts`
Expected: FAIL (`access` não existe, coluna `in_app` não existe).

- [ ] **Step 3: Migration**

```sql
-- in_app: a pessoa tem como abrir o chamado no sistema; o WhatsApp só avisa.
-- Rollback (depois de reverter o código): apagar as mensagens 'nudge', voltar o CHECK da 0164 e DROP COLUMN in_app.
ALTER TABLE support_tickets ADD COLUMN in_app boolean NOT NULL DEFAULT false;
UPDATE support_tickets SET in_app = true WHERE source = 'app' OR (tenant_id IS NOT NULL AND opened_by IS NOT NULL);
GRANT INSERT (in_app) ON support_tickets TO app_user;
ALTER TABLE support_ticket_messages DROP CONSTRAINT support_ticket_messages_wa_kind_check;
ALTER TABLE support_ticket_messages ADD CONSTRAINT support_ticket_messages_wa_kind_check
  CHECK (wa_kind IN ('received', 'reply', 'ask', 'resolve', 'auto_close', 'check', 'nudge'));
```

Antes do UPDATE, copiar da `0159` a trava que falha sem superusuário ou BYPASSRLS (a tabela tem RLS forçada).

- [ ] **Step 4: Implementar `access.ts` e ligar em `core.ts` e `whatsapp.ts`**

`openedBy`: login do salão cujo `memberships.phone_e164` casa por `phoneKey`, ou login com papel diferente de `owner` cujo cadastro (`professionals` por `memberships.professional_id`) casa. Mais de um login diferente = `null`. `inApp`: algum login do salão casa por uma das duas vias (inclusive o da dona pelo cadastro, que não vira `openedBy`), ou `tenants.business_phone` casa, ou contato em `bolha_contacts` deste salão com `verified_email_at` casa. Comparar sempre com `phoneKey` no código, como hoje. Dentro de transação, usar o `tx` recebido.

- [ ] **Step 5: Rodar os testes do Step 2 e `tests/db/chamados-schema.test.ts tests/db/ticket-findings.test.ts tests/db/ticket-decide.test.ts`**

Expected: PASS.

- [ ] **Step 6: Commit** — `feat(chamados): marca quem responde no sistema e acha o autor pelo cadastro`

---

### Task 2: WhatsApp só avisa

**Files:**
- Modify: `src/features/chamados/texts.ts`, `src/features/chamados/outbox.ts` (`Claimed`, `claim`, `textFor`), `src/features/chamados/core.ts` (corpo do "recebemos")
- Test: `tests/unit/chamados-texts.test.ts`, `tests/unit/chamados-outbox.test.ts`, `tests/db/chamados-outbox.test.ts`

**Interfaces**
- Consumes: `inAppSql` (Task 1).
- Produces, em `texts.ts`:
  - `ticketLink(n: number): string` = `${APP_URL}/ajustes/suporte?chamado=${n}` (`APP_URL` de `suporte-ia/guia/tipos`)
  - `openedText(n: number, title: string, inApp: boolean): string`
  - `receivedBody(n: number): string` (gravado no chamado) e `receivedText(n: number): string` (WhatsApp)
  - `noticeText(kind: "reply" | "ask" | "check" | "resolve" | "nudge" | "auto_close", n: number): string`
  - `onlyInSystemText(n: number): string`, `alreadyOpenText(n: number): string`
  - `askedTicket` reconhece também os avisos `ask`, `check` e `nudge`; `checkedTicket` não.
- `Claimed` ganha `inApp: boolean`.

- [ ] **Step 1: Testes de texto, com os valores exatos**

```ts
const link = "https://app.bubbly.app.br/ajustes/suporte?chamado=1042";
expect(openedText(1042, title, true)).toBe(`Abri o chamado #1042: ${title}.\nA resposta vai chegar dentro do sistema, e eu te aviso aqui quando chegar 🫧\n${link}`);
expect(openedText(1042, title, false)).toBe(`Abri o chamado #1042: ${title}. Te aviso por aqui quando tiver novidade 🫧`);
expect(receivedBody(1042)).toBe("Recebemos o chamado #1042. A resposta vai chegar dentro do sistema, e eu te aviso quando chegar 🫧");
expect(receivedText(1042)).toBe(`${receivedBody(1042)}\n${link}`);
expect(noticeText("reply", 1042)).toBe(`A equipe respondeu o seu chamado #1042. Veja no sistema:\n${link}`);
expect(noticeText("ask", 1042)).toBe(`A equipe precisa de uma resposta sua no chamado #1042. Abra o sistema para ver e responder:\n${link}`);
expect(noticeText("check", 1042)).toBe(`A equipe respondeu o chamado #1042 e quer saber se deu certo. Abra o sistema para ver e responder:\n${link}`);
expect(noticeText("nudge", 1042)).toBe(`A equipe ainda espera a sua resposta no chamado #1042. Abra o sistema para ver e responder:\n${link}`);
expect(noticeText("resolve", 1042)).toBe(`Seu chamado #1042 foi concluído ✅ Veja a nota no sistema:\n${link}`);
expect(noticeText("auto_close", 1042)).toBe(`Encerrei o chamado #1042 porque ficou sem resposta. Se ainda precisar, responda no sistema em até 7 dias:\n${link}`);
expect(onlyInSystemText(1042)).toBe(`Por aqui é só consulta 💜 Para a equipe receber, responda no chamado:\n${link}`);
expect(alreadyOpenText(1042)).toBe(`Você já tem o chamado #1042. Para a equipe receber, escreva nele:\n${link}`);
for (const k of ["ask", "check", "nudge"] as const) expect(askedTicket(noticeText(k, 1042))).toBe(1042);
expect(askedTicket(noticeText("reply", 1042))).toBeNull();
expect(checkedTicket(noticeText("check", 1042))).toBeNull();
```

- [ ] **Step 2: Testes da fila (banco)**

Para `reply`, `ask`, `check` e `resolve` num chamado `in_app`: o texto enviado é `noticeText(kind, n)` e não contém o corpo escrito pela equipe. Com `in_app = false`, ou com `in_app` e salão com `closed_at`, sai o `teamText` de hoje, com o corpo. Os testes atuais da fila usam chamado sem salão e devem passar sem mudar.

- [ ] **Step 3: Rodar e ver falhar**

Run: `pnpm vitest run tests/unit/chamados-texts.test.ts tests/unit/chamados-outbox.test.ts tests/db/chamados-outbox.test.ts`
Expected: FAIL.

- [ ] **Step 4: Implementar**

`claim` devolve `inAppSql("t")` como `inApp`. `textFor`: `received` usa `receivedText`; com `inApp`, `noticeText`; sem, o de hoje. `openTicket` grava `receivedBody` no chamado.

- [ ] **Step 5: Rodar os mesmos testes e `tests/db/chamados-core.test.ts`** — Expected: PASS.

- [ ] **Step 6: Commit** — `feat(chamados): WhatsApp avisa com link, sem o texto da equipe`

---

### Task 3: Resposta escrita no WhatsApp vira link

**Files:**
- Modify: `src/features/chamados/whatsapp.ts` (`open`, `update`, `answerWaiting`), `src/features/bolha/handle.ts`, `src/features/suporte-ia/agent.ts` (`RULES`, `contextBlock`, `runAgentTool`, `runSupportAgent`, `PROMPT_VERSION`), `src/features/suporte-ia/store.ts` (`updateTicket`), `src/features/suporte-ia/links.ts`
- Test: `tests/db/chamados-whatsapp.test.ts`, `tests/unit/bolha-handle.test.ts`, `tests/unit/suporte-ia-agent.test.ts`, `tests/unit/suporte-ia-links.test.ts`, `tests/eval/suporte-ia-casos.json`

**Interfaces**
- Consumes: `PhoneTicket.inApp`, `inAppSql`, `onlyInSystemText`, `alreadyOpenText`, `openedText`, `askedTicket`, `ticketLink`.
- Produces:
  - `TicketPort.open` devolve `{ number; title; joined; inApp }`. `joined && inApp` = nada gravado.
  - `TicketPort.update` devolve também `"so_no_sistema"`: chamado `inApp`, qualquer ação, nada gravado.
  - `TicketPort.answerWaiting` devolve `{ number; confirmed; inApp } | null`. `inApp` = nada gravado, `confirmed: false`.
  - `SupportDeps["run"]` e `runSupportAgent` devolvem também `onlyInSystem?: number`: a ferramenta recebeu `so_no_sistema` para esse chamado.

- [ ] **Step 1: Testes de banco**

Num chamado `in_app`, nos três caminhos (`open` que junta, `update` com as três ações, `answerWaiting`): o retorno é o do contrato acima, a contagem de mensagens não muda e `status`, `waiting_since`, `confirmed_at` ficam iguais. Os testes atuais, sem salão ou com telefone desconhecido, passam sem mudar; os que usam `member()` e esperam gravação passam a usar profissional sem login.

- [ ] **Step 2: Testes de `handleBolha`** (reaproveitar `withTickets`, `asked`, `warm`)

| Situação (chamado `inApp`) | Esperado |
|---|---|
| último envio foi o aviso `ask`; o agente só respondeu "Obrigada!" | sai `"Obrigada!\n\n" + onlyInSystemText(1042)`; `answerWaiting` não é chamado; `notifyTicket` não é chamado |
| o mesmo, e a resposta do agente já traz `ticketLink(1042)` | o link sai uma vez só |
| `run` devolve `onlyInSystem: 1042` com `reply` | sai só `onlyInSystemText(1042)` |
| `run` devolve `onlyInSystem: 1042` com handoff que abre o 1043 | sai `openedText(1043, …, true) + "\n\n" + onlyInSystemText(1042)` |
| handoff que junta (`joined`, `inApp`), motivo `bug` | sai `alreadyOpenText(1042)`; sem aviso à equipe; sem silêncio |
| o mesmo, motivo `reclamacao` | o texto igual; `notifyHuman(PHONE, resumo, "reclamacao")`; sem silêncio |
| IA desligada, foto ou limite do dia, último envio foi o aviso `ask` | sai `onlyInSystemText(1042)` |
| IA desligada, chamado esperando, mas o último envio **não** foi aviso dele | fluxo normal (menu ou vendas), sem o link |
| pessoa em silêncio, chamado esperando | nada sai; `notifyHuman(…, "esperando")`, salvo com o dono conversando |

- [ ] **Step 3: Testes do agente e dos links**

O contexto traz `#1042 "título" (Esperando você, responde em <ticketLink>)` só para `inApp`. A ferramenta que recebe `so_no_sistema` devolve erro ao modelo, não preenche `updated` e preenche `onlyInSystem`. `withLinks` e `hasUnknownLink` aceitam `https://app.bubbly.app.br/ajustes/suporte?chamado=1042` e continuam trocando `…?chamado=abc` e `…?chamado=1042&x=1`.

- [ ] **Step 4: Rodar e ver falhar**

Run: `pnpm vitest run tests/unit/bolha-handle.test.ts tests/unit/suporte-ia-agent.test.ts tests/unit/suporte-ia-links.test.ts tests/db/chamados-whatsapp.test.ts`
Expected: FAIL nos casos novos.

- [ ] **Step 5: Implementar**

Em `handle.ts`, calcular uma vez, antes dos comandos, `question = lastOut?.kind === "notice" ? askedTicket(lastOut.text) : null`. `acknowledgeWaiting` com retorno `inApp` só responde se `question === answered.number`; senão devolve `false` e a mensagem segue o fluxo. No `RULES`, a linha da situação passa a: "Pergunta sobre a situação de um chamado: responda pela lista do contexto, com o número, sem prometer prazo. Se ele traz 'responde em', diga que a conversa é dentro do sistema e mande esse link." Subir `PROMPT_VERSION`.

- [ ] **Step 6: Rodar os testes do Step 4** — Expected: PASS.

- [ ] **Step 7: Casos da prova da IA**

Acrescentar em `suporte-ia-casos.json`, no formato dos que já existem: "como tá meu chamado?" (cita #1042 e o link) e "foi com a Ana, às 14h" (não diz que registrou). Pedir o OK do Fernando para `pnpm eval:suporte`; sem OK, escrever no PR que a prova não rodou.

- [ ] **Step 8: Commit** — `feat(bolha): resposta a chamado pelo WhatsApp recebe o link do sistema`

---

### Task 4: Alerta no Painel, push e nota na folha do chamado

**Files:**
- Create: `src/features/chamados/push.ts`
- Modify: `src/features/chamados/core.ts`, `texts.ts` (`ticketPush`), `rules.ts` (`STATUS_LABEL`), `admin-actions.ts`, `admin-write.ts` (`pushTargets`), `agente/decide.ts` (`Approved`), `ui/TicketSheet.tsx`, `ui/TicketList.tsx`, `src/features/support/ui/PlatformNotices.tsx`, `src/features/support/ui/AvisosPilha.tsx`
- Test: `tests/unit/chamados-ui.test.tsx`, `tests/unit/chamados-texts.test.ts`, `tests/unit/chamados-admin-actions.test.ts`, `tests/db/chamados-core.test.ts`, `tests/db/chamados-admin.test.ts`, `tests/e2e/chamados.spec.ts`

**Interfaces — Produces:**
- `core.ts`: `waitingTicket(tx: Tx, v: Viewer): Promise<{ number: number; title: string } | null>`
- `TicketDetail` ganha `note: string | null`
- `texts.ts`: `ticketPush(n: number, awaits: boolean): PushPayload`
- `admin-write.ts`: `pushTargets(tenantId: string, openedBy: string | null, awaits: boolean): Promise<Set<string>>`
- `push.ts`: `pushTicketNews(t: { number: number; tenantId: string; openedBy: string | null }, awaits: boolean): Promise<void>` (sai de `admin-actions.ts`; o worker usa na Task 5)
- `approveSuggestion` devolve também `kind: TeamKind`. `awaits` = `kind` é `ask` ou `check`.

- [ ] **Step 1: Testes de banco**

- `waitingTicket`: chamado `waiting` aparece para quem abriu, antes e depois de `markTicketRead`; some depois de `writeToTicket`; com dois, vem o de `status_changed_at` mais novo; a dona não recebe o da profissional; com `opened_by` nulo, só a dona recebe.
- `getTicket` de resolvido por `teamWrite(…, "resolve", …, "Já voltou")`: `note === "Já voltou"` e essa mensagem sai de `messages`. Reaberto: `note === null` e a mensagem volta à conversa. Encerrado sozinho: `note === null`.
- `pushTargets(…, true)`: só quem abriu ou, sem autor, os donos. Com `false`, como hoje.

- [ ] **Step 2: Testes de tela e textos**

```ts
expect(ticketPush(1042, true).body).toBe("A equipe espera sua resposta no chamado #1042.");
expect(ticketPush(1042, false).body).toBe("Novidade no chamado #1042.");
```

- Painel, com e sem vidro: "A equipe espera sua resposta", "Chamado #1042: Lembrete não está saindo" e link "Responder" para `/ajustes/suporte?chamado=1042`, sem botão de fechar, antes dos avisos importantes. Novidade do mesmo chamado não vira segundo cartão; de outro chamado, vira.
- Folha concluída: "Chamado #1042 · Concluído", título "Chamado concluído" com a nota acima da conversa; até 7 dias só "Ainda preciso de ajuda"; depois, "Abrir chamado". Em `checking`, os dois botões de hoje.
- Lista: "Ver concluídos".

- [ ] **Step 3: Rodar e ver falhar**

Run: `pnpm vitest run tests/unit/chamados-ui.test.tsx tests/unit/chamados-texts.test.ts tests/unit/chamados-admin-actions.test.ts tests/db/chamados-core.test.ts tests/db/chamados-admin.test.ts`
Expected: FAIL.

- [ ] **Step 4: Implementar**

A nota é o corpo da última mensagem `resolve` com o chamado `resolved`. Cor do alerta: `bg-wait-bg` / `text-wait`. Da nota: `bg-ok-bg` / `text-ok`. A lista e a folha usam `STATUS_LABEL.resolved = "Concluído"`; buscar `resolvid` em `src/features/chamados` e trocar só o que a pessoa lê.

- [ ] **Step 5: Rodar os testes do Step 3** — Expected: PASS.

- [ ] **Step 6: e2e**

Em `chamados.spec.ts`: resolver também inserindo a mensagem `resolve` com uma nota; conferir a nota, a ausência de "Deu certo" e o reabrir por "Ainda preciso de ajuda". Depois, por SQL, `waiting` com uma mensagem `ask`: o Painel mostra o alerta, abrir o chamado e voltar não o tira, responder tira.

Run: `pnpm test:e2e tests/e2e/chamados.spec.ts --trace off` — Expected: PASS.

- [ ] **Step 7: Commit** — `feat(chamados): alerta no Painel até responder e nota de conclusão em destaque`

---

### Task 5: Lembrete de 24 h e encerramento

**Files:**
- Create: `src/features/chamados/nudge.ts`
- Modify: `src/features/chamados/outbox.ts` (`Claimed`, `runTicketOutbox`, `autoCloseTickets`), `src/features/chamados/rules.ts` (`NUDGE_HOURS = 24`), `src/features/chamados/texts.ts`, `src/features/chamados/admin.ts`, `src/worker/index.ts`
- Test: `tests/db/chamados-outbox.test.ts`, `tests/unit/chamados-outbox.test.ts`

**Interfaces**
- Consumes: `inAppSql`, `noticeText("nudge", n)`, `pushTicketNews`.
- Produces: `nudgeTickets(now: Date): Promise<{ number: number; tenantId: string; openedBy: string | null }[]>`; `texts.ts` ganha `NUDGE_BODY = "Lembrete: a equipe ainda espera a sua resposta neste chamado."` e `autoClosedBody(n: number): string`; `Claimed` ganha `waiting: boolean`.

- [ ] **Step 1: Testes que falham**

- `nudgeTickets`: `waiting` há 23 h, nada; há 25 h, uma mensagem `system` / `nudge` com `NUDGE_BODY`, `pending` com telefone e `none` sem; segunda chamada, nada; nova pergunta (`teamWrite` `ask`) e mais 25 h, outro lembrete; `in_app = false` ou salão encerrado, nada; o lembrete não muda `status_changed_at`.
- Fila: `nudge` de chamado que já não está `waiting` vira `skipped`, sem envio. No Admin, essa mensagem vem com `waStatus: "none"` (o selo diria "A pessoa pediu para parar").
- `autoCloseTickets`: chamado `in_app` há 8 dias em `waiting`, com mensagem da pessoa no WhatsApp há 2 dias, encerra. Com `in_app = false`, não encerra, como hoje. O corpo gravado no `in_app` é `autoClosedBody(n)`: "Encerrei o chamado #N porque ficou sem resposta. Se ainda precisar, é só escrever aqui em até 7 dias."

- [ ] **Step 2: Rodar e ver falhar**

Run: `pnpm vitest run tests/db/chamados-outbox.test.ts tests/unit/chamados-outbox.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar**

`nudgeTickets` numa transação com trava `pg_advisory_xact_lock(hashtext('support-nudge'))`, chamados travados com `for update skip locked` e a condição de não haver `nudge` com `created_at >= status_changed_at`. `teamRetry` trata `nudge` como `ask` (só reenvia em `waiting`), e `noRetry` também.

- [ ] **Step 4: Worker**

Fila `support-ticket-nudge`, cron `0 12-23 * * *` (9h às 20h de Brasília). Para cada retorno, `pushTicketNews(t, true)`; falha de um push vai para o log com `errCode` e não para os outros. Log: `ticket_nudge_run` com a quantidade.

- [ ] **Step 5: Rodar os testes do Step 2** — Expected: PASS.

- [ ] **Step 6: Commit** — `feat(chamados): um lembrete em 24 h e encerramento que não depende do WhatsApp`

---

### Task 6: Concluir com nota no Admin

**Files:**
- Modify: `src/features/chamados/admin.ts` (`AdminTicketDetail.inApp: boolean`, por `inAppSql("s")`), `ui/AdminTicketSheet.tsx`, `ui/ticket-tabs.ts`
- Test: `tests/unit/chamados-admin-ui.test.tsx`, `tests/db/chamados-admin.test.ts`

**Interfaces — Consumes:** `answerTicket({ number, kind: "resolve", body })`, que não muda.

- [ ] **Step 1: Testes que falham**

- A folha tem "Responder", "Pedir informação" e, abaixo, "Concluir chamado", ligado mesmo sem texto e também com uma sugestão pronta na tela.
- "Concluir chamado" troca o formulário por: título "Concluir chamado #1042", campo "Nota de conclusão", botões "Concluir" (desligado sem nota) e "Voltar". "Voltar" traz de volta o texto que estava na resposta.
- "Concluir" chama `answerTicket({ number: 1042, kind: "resolve", body: nota })`; sucesso avisa "Chamado concluído"; falha mantém a nota no campo.
- Ajuda sob o campo da resposta: `inApp`, "Ela lê e responde no sistema. No WhatsApp vai só o aviso."; `inApp` sem telefone, "Ela lê e responde no sistema."; senão "Sem acesso ao sistema: vai pelo WhatsApp." Sob a nota: "A nota fica no chamado e a pessoa consegue ler."
- "Abrir no WhatsApp" só com telefone e `inApp: false`.
- Aba "Concluídos", vazia: "Nenhum chamado concluído ainda."

- [ ] **Step 2: Rodar e ver falhar**

Run: `pnpm vitest run tests/unit/chamados-admin-ui.test.tsx tests/db/chamados-admin.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar** na mesma folha, sem abrir uma segunda por cima. O foco vai para o campo da nota ao abrir e volta ao botão ao cancelar.

- [ ] **Step 4: Rodar os testes do Step 2** — Expected: PASS.

- [ ] **Step 5: Commit** — `feat(admin): concluir chamado com nota`

---

### Task 7: Fichas, conferência e PR

**Files:**
- Modify: `docs/modulos/suporte.md`, `docs/modulos/bolha.md`, `docs/modulos/_ligacoes.md` (fila nova), `src/features/suporte-ia/guia/ajustes.ts` (passos do chamado)

- [ ] **Step 1:** No guia, o segundo passo passa a: "Em “Seus chamados” dá para ver a situação. A resposta da equipe chega ali, e é ali que você responde. O WhatsApp e o celular só avisam." Rodar `pnpm vitest run tests/unit/suporte-ia-guia.test.ts tests/unit/suporte-ia-guia-cobertura.test.ts`: PASS.
- [ ] **Step 2:** Atualizar as três fichas com `in_app`, os avisos sem conteúdo, o lembrete e a nota.
- [ ] **Step 3:** `pnpm lint`, `pnpm typecheck`, `pnpm test` e `pnpm test:e2e --trace off`. Colar o resultado no PR. Falha antiga da `main` é apontada como tal, com prova.
- [ ] **Step 4:** No app local, com e sem vidro, a 375 px e no desktop, comparar com a prancha os quadros 2, 3, 4, 5 e 6. Prints no PR.
- [ ] **Step 5:** `graphify update .`, commit `docs(suporte): chamado respondido no sistema`, push e PR rascunho. Merge só com OK do Fernando.
- [ ] **Step 6:** Depois do merge, em produção, um chamado de teste do Fernando: abrir pelo WhatsApp, perguntar pelo Admin, receber o aviso com link, responder no sistema, concluir com nota.
