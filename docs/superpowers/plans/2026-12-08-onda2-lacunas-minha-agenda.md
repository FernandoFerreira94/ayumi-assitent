# Onda 2 (lacunas vs Minha Agenda) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Entregar a onda 2: lista de espera (PR 2.1) e link público de agendamento `/s/<nome>` para o plano Individual, sem sinal online (PR 2.2).

**Architecture:** Uma função única de horários livres (`loadFreeSlots`) passa a servir Vagas, lista de espera e link público. A lista de espera é uma tabela nova com RLS; um job do worker compara a lista com os horários livres e avisa a dona por sino e push, sem nunca escrever para a cliente. O link público é uma rota fora de `(app)` que resolve o estabelecimento pelo endereço curto, confirma o telefone com código enviado pelo WhatsApp já conectado da dona e grava o agendamento pelo mesmo `insertAppointment`, protegido pela constraint `appointments_no_overlap` que já existe.

**Tech Stack:** Next.js (server actions e rotas públicas), Drizzle + Postgres com RLS (`withTenant`, `getDb`), Vitest, Playwright, vaul (folhas), `components/ui/*`.

**Spec:** `docs/superpowers/specs/2026-12-04-lacunas-minha-agenda-design.md` (seções 2.1 e 2.2). Formato e regras herdados de `docs/superpowers/plans/2026-12-04-onda1-lacunas-minha-agenda.md`.

## Global Constraints

- Caminho de leitura do `AGENTS.md`: ficha do módulo em `docs/modulos/` antes de mexer; atualizar a ficha ao terminar (agenda, clientes, mensagens e uma ficha nova `agendamento-online.md`).
- **Nada sai sozinho para a cliente sem ordem da dona.** Única exceção, pedida pela própria cliente: o código de confirmação e a confirmação do agendamento feito por ela no link.
- **Visual leve** (regra 04/12): só o relevante; cartão sem conteúdo não aparece; preferir linha/chip num cartão existente; componentes flutuantes de vidro; número importante grande.
- Ação sempre em folha/diálogo (vaul), nunca página nova dentro do app. Toast no topo (`notify`). Loading, erro e sucesso visíveis.
- Prancha HTML local (`Projetos\bubbly\prancha-onda2.html`) aprovada pelo Fernando por escrito **antes** de qualquer task de UI. Nunca artifact.
- Configuração em **um lugar só**: lista de espera não tem ajuste; link público só em Ajustes > "Agendamento online".
- Migrations SQL versionadas em `src/db/migrations/`. Esta onda usa **0118 a 0120** (última na main em 08/12: `0117_package_nudges.sql`). Conferir `ls src/db/migrations | tail -3` e as threads abertas ao começar; renumerar se colidir. Só tabelas novas e colunas anuláveis ou com default; nada apagado. Coluna nova em `tenants` precisa de `GRANT UPDATE (col) TO app_user`. Toda tabela com `tenant_id` tem RLS `ENABLE` + `FORCE` + política `tenant_isolation`, igual a `0114_profile_links.sql`.
- Tabela de freio público (sem `tenant_id`) segue `profile_link_attempts`: 1 linha por (hash SHA-256, hora), nunca IP ou telefone em claro.
- Testes de banco só em banco `_test` (`tests/db-guard.ts`); `.env.local` é produção, nunca usar.
- Execução no PC do Fernando (branch a partir de `origin/main`), testes via Remote Control. Modelo de execução: Sonnet.
- Horários em `America/Sao_Paulo`; datas `YYYY-MM-DD`, horas `HH:mm`, como em `src/features/hours/slots.ts`.
- Textos neutros ("o cliente", "estabelecimento"), pt-BR, sem "responder SAIR". Nunca citar o nome do Fernando na página pública.
- Fim de cada task: `pnpm typecheck && pnpm lint && pnpm test <arquivos da task>`; e2e do módulo se mexeu em tela.
- Um PR rascunho por grupo: **PR 2.1** = Tasks 2-5; **PR 2.2** = Tasks 6-10. Prints celular e desktop. Execução: subagente Sonnet por task + revisor Sonnet novo; Opus lê o resumo da revisão nas Tasks 4 e 8.

## Review Focus

1. Dois clientes no mesmo horário pelo link (duas abas confirmando juntas, ou a dona marcando no app ao mesmo tempo): só um grava; o outro vê "Esse horário acabou de ser ocupado" e a lista de horários atualizada (Task 8, teste de corrida contra `appointments_no_overlap`).
2. Job da lista de espera rodando 2x ou com dois workers: a dona recebe um push só por (entrada, horário) (Task 4, UNIQUE + teste).
3. Força bruta no código: 5 tentativas erradas invalidam o código; mais de 3 códigos por telefone por hora ou 10 por IP por hora são recusados, sem dizer se o telefone existe (Task 7).
4. Página pública nunca vaza dado de outra cliente: resposta de horários só tem `HH:mm`, sem nome, serviço ou id de agendamento ocupado (Task 6, teste do formato da resposta).
5. Cliente já cadastrada pelo mesmo telefone (com ou sem `+55`, com ou sem 9): o link reaproveita a cliente existente e não pergunta o nome; cliente anonimizada ou com `opted_out_at` não recebe código (Task 7).

---

## PR 2.1: Lista de espera

### Task 1: Prancha da onda 2

**Files:**
- Create (PC): `Projetos\bubbly\prancha-onda2.html` (também na Library do projeto)

- [ ] **Step 1:** Prancha com: botão "Colocar na lista de espera" no Agendar sem horário; folha da lista (serviço, dias, turnos); linha "Lista de espera" na ficha da cliente; aviso no sino "Abriu quinta 14h. 2 pessoas querem: Ana, Bia" com "Chamar" e "Agendar"; Ajustes > Agendamento online; página `/s/<nome>` em 4 passos (serviço, dia/horário, telefone + código, nome e confirmar) e o estado "sem horário: entrar na lista".
- [ ] **Step 2:** Fernando aprova por escrito na thread. Ajustes pedidos entram aqui antes da Task 3.

### Task 2: Horários livres em um lugar só

**Files:**
- Create: `src/features/hours/free.ts`
- Modify: `src/app/(app)/vagas/page.tsx` (trocar a montagem inline por `loadFreeSlots`)
- Test: `tests/db/free-slots.test.ts`

**Interfaces:**
- Consumes: `freeSlots`, `Day`, `Busy` de `slots.ts`; `getHours`; `listDay`; `listBlocks`.
- Produces: `loadFreeSlots(tx: Tx, args: { from: string; days: number; durationMin: number; now: Date }): Promise<{ date: string; times: string[] }[]>` — só dias com pelo menos um horário; ocupados = agendamentos não cancelados + bloqueios + pausa; `notBefore = now`.

- [ ] **Step 1:** Teste de banco: expediente 09:00-12:00, agendamento 10:00-11:00 e bloqueio 11:00-11:30; `loadFreeSlots(tx,{from,days:1,durationMin:60,now})` → `[{date, times:["09:00"]}]`; agendamento cancelado não ocupa; dia fechado não aparece; `now` às 09:10 do mesmo dia tira `"09:00"`.
- [ ] **Step 2:** Rodar `pnpm test tests/db/free-slots.test.ts`. Esperado: FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `loadFreeSlots` e fazer a página Vagas usá-la sem mudar o que mostra.
- [ ] **Step 4:** `pnpm test tests/db/free-slots.test.ts` → PASS; e2e de Vagas existente → PASS. `pnpm typecheck && pnpm lint`.
- [ ] **Step 5:** Commit `refactor(vagas): horários livres em loadFreeSlots`.

### Task 3: Lista de espera: dado, regras e entrada

**Files:**
- Create: `src/db/migrations/0118_waitlist.sql`, `src/features/waitlist/rules.ts`, `src/features/waitlist/core.ts`, `src/features/waitlist/actions.ts`, `src/features/waitlist/WaitlistSheet.tsx`
- Modify: `src/db/schema.ts`; Agendar (estado "nenhum horário serve"); ficha da cliente (linha "Lista de espera")
- Test: `tests/unit/waitlist-rules.test.ts`, `tests/db/waitlist.test.ts`

**Interfaces:**
- Produces: tabela `waitlist_entries` (`id uuid`, `tenant_id`, `client_id` FK composta como `client_profile_links`, `service_ids uuid[] NOT NULL`, `weekdays smallint[] NOT NULL` (0-6, vazio = qualquer dia), `shifts text[] NOT NULL` (`manha` | `tarde` | `noite`, vazio = qualquer), `status text NOT NULL DEFAULT 'waiting'` CHECK `waiting|booked|removed|expired`, `source text NOT NULL DEFAULT 'owner'` CHECK `owner|public`, `expires_at timestamptz NOT NULL`, `appointment_id uuid null`, `created_at`). Índice `(tenant_id, status, expires_at)`. Uma entrada `waiting` por (cliente, conjunto de serviços): UNIQUE parcial.
- Produces: `WAITLIST_DAYS = 30`; `shiftOf(time: string): "manha" | "tarde" | "noite"` (manhã < 12:00, tarde < 18:00, noite ≥ 18:00); `fits(entry: { weekdays: number[]; shifts: string[] }, date: string, time: string): boolean`.
- Produces: `addToWaitlist(tx: Tx, tenantId: string, input: { clientId: string; serviceIds: string[]; weekdays: number[]; shifts: Shift[]; source: "owner" | "public" }, now: Date): Promise<ActionResult<{ id: string }>>`; `listWaitlist(tx: Tx, now: Date)` (só `waiting` e não vencidas, mais antigas primeiro); `removeFromWaitlist(tx: Tx, id: string)`; `markBooked(tx: Tx, entryId: string, appointmentId: string)`.
- Produces: server actions `addToWaitlistAction(raw: unknown)`, `removeFromWaitlistAction(id: string)`.

- [ ] **Step 1:** Testes unitários: `shiftOf("11:30")` → `"manha"`; `"12:00"` → `"tarde"`; `"18:00"` → `"noite"`; `fits({weekdays:[4],shifts:["tarde"]},"2026-12-10","14:00")` → `true` (quinta); mesmo dia `"09:00"` → `false`; `fits({weekdays:[],shifts:[]},…)` → `true`.
- [ ] **Step 2:** Rodar `pnpm test tests/unit/waitlist-rules.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Migration + schema + `rules.ts` + `core.ts` + actions (zod: ao menos 1 serviço; erro "Escolha o serviço").
- [ ] **Step 4:** Teste de banco: `addToWaitlist` grava com `expires_at = now + 30 dias`; repetir a mesma cliente e serviços devolve `fail("WAITLIST_DUPLICATE")`; `listWaitlist` não traz vencida nem removida; RLS: outro estabelecimento não vê.
- [ ] **Step 5:** UI conforme a prancha: botão no Agendar quando a cliente e o serviço estão escolhidos e não há horário que sirva; a folha já vem com cliente e serviço; ficha da cliente mostra a linha só se houver entrada `waiting`, com "Tirar da lista".
- [ ] **Step 6:** `pnpm test tests/unit/waitlist-rules.test.ts tests/db/waitlist.test.ts` → PASS. `pnpm typecheck && pnpm lint`.
- [ ] **Step 7:** Commit `feat(lista-espera): entrada pelo Agendar e pela ficha`.

### Task 4: Abriu horário: sino e push

**Files:**
- Create: `src/db/migrations/0119_waitlist_offers.sql`, `src/features/waitlist/match.ts`, `src/features/waitlist/run.ts`
- Modify: `src/features/notifications/core.ts` (novo `waitlistAvisos`), loader do sino, worker que já chama `src/features/push/run.ts`
- Test: `tests/unit/waitlist-avisos.test.ts`, `tests/db/waitlist-match.test.ts`

**Interfaces:**
- Consumes: `loadFreeSlots`, `fits`, `listWaitlist`, `sendToAll`.
- Produces: tabela `waitlist_offers` (`tenant_id`, `entry_id`, `slot_start timestamptz`, `notified_at`), UNIQUE `(entry_id, slot_start)`, RLS.
- Produces: `matchWaitlist(tx: Tx, now: Date, horizonDays = 14): Promise<{ slotStart: Date; date: string; time: string; serviceId: string; entries: { id: string; clientId: string; clientName: string }[] }[]>` — por horário livre que caiba na duração do serviço da entrada e em `fits`; entradas mais antigas primeiro; no máximo o primeiro horário que serve por entrada por dia.
- Produces: `notifyWaitlist(tx: Tx, port: PushPort, now: Date): Promise<PushRun>` — grava `waitlist_offers` com `ON CONFLICT DO NOTHING` e manda push só para o que foi inserido; também marca `expired` as vencidas.
- Produces: `waitlistAvisos(rows: Awaited<ReturnType<typeof matchWaitlist>>): Aviso[]` com texto pinado abaixo.

**Decisão [call]:** "abriu horário" é detectado pelo job a cada rodada do worker (cobre cancelar, remarcar, bloqueio removido, expediente ampliado e entrada nova que já tem horário), não por gancho em cada ação. Menos lugares para esquecer; o atraso é o intervalo do worker.

- [ ] **Step 1:** Teste unitário do texto: uma pessoa → `"Abriu quinta 14h. Ana quer esse horário"`; duas → `"Abriu quinta 14h. 2 pessoas querem: Ana, Bia"`; quatro → `"Abriu quinta 14h. 4 pessoas querem: Ana, Bia e mais 2"`. Hora cheia `14h`, quebrada `14h30`. Tom `"info"`.
- [ ] **Step 2:** Rodar `pnpm test tests/unit/waitlist-avisos.test.ts`. Esperado: FAIL.
- [ ] **Step 3:** Migration + `match.ts` + `run.ts` + `waitlistAvisos`; ligar `notifyWaitlist` no mesmo laço por tenant de `push/run.ts`.
- [ ] **Step 4:** Teste de banco: entrada quinta/tarde + agendamento quinta 14h; cancelar o agendamento → `matchWaitlist` traz quinta 14h com a entrada; `notifyWaitlist` 2x seguidas → 1 envio no port falso; entrada vencida vira `expired` e some; serviço de 90 min não cabe em buraco de 60.
- [ ] **Step 5:** Aviso do sino com dois botões: **Chamar** abre a `ChatSheet` da 1ª da fila com `initialText` `"Oi, Ana! Abriu um horário na quinta às 14h para Limpeza de pele. Quer que eu reserve para você?"` (editável, a dona envia); **Agendar** abre o Agendar com cliente, serviço, data e hora preenchidos e `waitlistEntryId`.
- [ ] **Step 6:** `pnpm test tests/unit/waitlist-avisos.test.ts tests/db/waitlist-match.test.ts` → PASS. `pnpm typecheck && pnpm lint`.
- [ ] **Step 7:** Commit `feat(lista-espera): aviso de horário aberto no sino e push`.

### Task 5: Agendar a partir da lista

**Files:**
- Modify: action de criar agendamento (aceita `waitlistEntryId?: string`), `src/features/waitlist/core.ts`
- Test: `tests/db/waitlist-book.test.ts`, e2e `tests/e2e/lista-espera.spec.ts`

**Interfaces:**
- Consumes: `markBooked`, `insertAppointment`.

- [ ] **Step 1:** Teste de banco: criar agendamento com `waitlistEntryId` deixa a entrada `booked` com `appointment_id` na mesma transação; se a gravação falhar por conflito, a entrada continua `waiting`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** e2e: colocar cliente na lista → cancelar horário que serve → rodar o job (rota de teste existente do worker) → sino mostra o aviso → Agendar → salvar → linha da lista some da ficha.
- [ ] **Step 5:** `pnpm test tests/db/waitlist-book.test.ts` e o e2e → PASS. Atualizar `docs/modulos/` (agenda e clientes). Commit `feat(lista-espera): agendar pela lista`. Abrir **PR 2.1** rascunho.

---

## PR 2.2: Link público de agendamento (Individual)

### Task 6: Endereço curto, ajustes e leitura pública

**Files:**
- Create: `src/db/migrations/0120_public_booking.sql`, `src/features/public-booking/slug.ts`, `src/features/public-booking/settings.ts`, `src/features/public-booking/public.ts`, `src/features/public-booking/SettingsSheet.tsx`
- Modify: `src/db/schema.ts`; Ajustes (entrada "Agendamento online")
- Test: `tests/unit/public-slug.test.ts`, `tests/db/public-booking-read.test.ts`

**Interfaces:**
- Produces: colunas em `tenants`: `public_slug text null UNIQUE` (CHECK `^[a-z0-9](-?[a-z0-9]){2,29}$`), `public_booking_on boolean NOT NULL DEFAULT false`, `public_needs_ok boolean NOT NULL DEFAULT false`; em `services`: `public_visible boolean NOT NULL DEFAULT true`. GRANTs de UPDATE das quatro.
- Produces: `normalizeSlug(raw: string): string` (minúsculas, sem acento, espaço vira `-`); `slugProblem(slug: string): "formato" | "reservado" | null`; `RESERVED_SLUGS` **[call]** = `admin, api, app, ajuda, bubbly, c, conta, entrar, login, mapa, offline, p, s, suporte, termos, privacidade, primeiro-acesso, redefinir-senha, www`.
- Produces: `savePublicSettings(tx: Tx, tenantId: string, input: { on: boolean; slug: string; needsOk: boolean; serviceIds: string[] }): Promise<ActionResult>` — ligar exige WhatsApp conectado (`fail("WHATSAPP_REQUIRED")`, texto "Conecte o WhatsApp para ligar: o código vai por ele"); slug em uso → `fail("SLUG_TAKEN")`.
- Produces: `loadPublicPage(slug: string, now: Date): Promise<null | { tenantId: string; name: string; services: { id: string; name: string; durationMin: number; priceCents: number; needsDeposit: boolean }[] }>` (via `getDb` só no SELECT do tenant pelo slug com `public_booking_on`, depois `withTenant`); `loadPublicSlots(slug: string, serviceId: string, from: string, now: Date): Promise<{ date: string; times: string[] }[] | null>` (14 dias, usa `loadFreeSlots`).

- [ ] **Step 1:** Testes unitários: `normalizeSlug("Studio Ána Paula")` → `"studio-ana-paula"`; `slugProblem("ab")` → `"formato"`; `slugProblem("admin")` → `"reservado"`; `slugProblem("studio-ana")` → `null`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Migration + schema + módulos + folha em Ajustes conforme a prancha.
- [ ] **Step 4:** Teste de banco: link desligado → `loadPublicPage` `null`; serviço com `public_visible=false` não aparece; serviço com sinal obrigatório vem com `needsDeposit: true`; **resposta de `loadPublicSlots` serializada em JSON não contém nenhum nome de cliente nem id de agendamento** (Review Focus 4); ligar sem WhatsApp → `WHATSAPP_REQUIRED`; slug repetido em outro tenant → `SLUG_TAKEN`.
- [ ] **Step 5:** `pnpm test tests/unit/public-slug.test.ts tests/db/public-booking-read.test.ts` → PASS. `pnpm typecheck && pnpm lint`.
- [ ] **Step 6:** Commit `feat(agendamento-online): endereço, ajustes e leitura pública`.

### Task 7: Código pelo WhatsApp

**Files:**
- Create: `src/features/public-booking/otp.ts`, `src/features/public-booking/otp-rules.ts`
- Modify: `src/db/migrations/0120_public_booking.sql` (tabelas abaixo)
- Test: `tests/unit/public-otp-rules.test.ts`, `tests/db/public-otp.test.ts`

**Interfaces:**
- Produces: tabela `public_booking_codes` (`id`, `tenant_id`, `phone_e164`, `code_hash`, `expires_at`, `tries smallint DEFAULT 0`, `used_at`), RLS; tabela `public_booking_attempts` (`key_hash`, `hour`, `count`) sem tenant, como `profile_link_attempts`.
- Produces: `CODE_MINUTES = 10`, `CODE_MAX_TRIES = 5`, `MAX_CODES_PER_PHONE_HOUR = 3`, `MAX_CODES_PER_IP_HOUR = 10`; `newCode(): string` (6 dígitos, `crypto.randomInt`).
- Produces: `requestCode(slug: string, rawPhone: string, ip: string, now: Date): Promise<ActionResult>` — normaliza para E.164 com o normalizador de telefone já usado em clientes; recusa cliente anonimizada ou `opted_out_at` com a **mesma** resposta de sucesso (não revela); envia `"Seu código Bubbly para agendar em {estabelecimento}: 123456. Vale 10 minutos."` pelo WhatsApp do tenant.
- Produces: `verifyCode(slug: string, rawPhone: string, code: string, now: Date): Promise<ActionResult<{ ticket: string; knownName: string | null }>>` — `ticket` é token aleatório de uso único (hash gravado no código, vale 15 min) que a Task 8 exige; `knownName` vem da cliente existente pelo telefone.

- [ ] **Step 1:** Testes unitários das regras: código expirado; 5ª tentativa errada invalida; comparação em tempo constante (`timingSafeEqual`).
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar.
- [ ] **Step 4:** Teste de banco com port de WhatsApp falso: 4º pedido do mesmo telefone na hora → `fail("CODE_RATE_LIMITED")`; 11º do mesmo IP → idem; telefone `11 98765-4321` acha a cliente gravada como `+5511987654321` e devolve `knownName`; cliente com `opted_out_at` não recebe mensagem e a resposta é igual; código certo duas vezes → a segunda falha.
- [ ] **Step 5:** `pnpm test tests/unit/public-otp-rules.test.ts tests/db/public-otp.test.ts` → PASS. Commit `feat(agendamento-online): código de confirmação pelo WhatsApp`.

### Task 8: Confirmar o agendamento

**Files:**
- Create: `src/features/public-booking/book.ts`
- Test: `tests/db/public-book.test.ts`

**Interfaces:**
- Consumes: `verifyCode` (ticket), `insertAppointment`, `sendBookingNow`, `sendToAll`, `addToWaitlist`.
- Produces: `bookPublic(slug: string, input: { ticket: string; serviceId: string; date: string; time: string; name?: string; birthday?: { day: number; month: number } }, now: Date): Promise<ActionResult<{ status: "confirmed" | "pending_confirmation" }>>` — cria a cliente se não existe (nome obrigatório só nesse caso), grava com status `pending_confirmation` se `public_needs_ok`, senão `confirmed`; conflito com `appointments_no_overlap` → `fail("SLOT_TAKEN")`; serviço com `needsDeposit` → `fail("NEEDS_WHATSAPP")`; depois de gravar, push e aviso no sino da dona `"Novo agendamento pelo link: Ana, quinta 14h"` (aviso via novo `publicBookingAvisos` em `notifications/core.ts`, tom `"success"`; `pending_confirmation` já cai nas pendências) e confirmação ao cliente com o texto de hoje (`sendBookingNow`).
- Produces: `joinWaitlistPublic(slug: string, input: { ticket: string; serviceId: string; weekdays: number[]; shifts: Shift[]; name?: string }, now: Date): Promise<ActionResult>` → `addToWaitlist` com `source: "public"`.

- [ ] **Step 1:** Teste de corrida: dois `bookPublic` em paralelo para o mesmo horário → um `ok`, outro `fail("SLOT_TAKEN")`, um só agendamento no banco (Review Focus 1). Também: ticket usado de novo → `fail("TICKET_INVALID")`; `public_needs_ok=true` → `pending_confirmation`; horário fora de `loadFreeSlots` (ex.: pausa) → `SLOT_TAKEN`.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar (reconferir o horário com `loadFreeSlots` dentro da transação antes de inserir; a constraint é a última trava).
- [ ] **Step 4:** `pnpm test tests/db/public-book.test.ts` → PASS. Commit `feat(agendamento-online): confirmar e entrar na lista pelo link`.

### Task 9: Página `/s/<nome>`

**Files:**
- Create: `src/app/s/[slug]/page.tsx`, `src/app/s/[slug]/BookingFlow.tsx`, `src/app/s/[slug]/actions.ts`
- Test: `tests/e2e/agendamento-online.spec.ts`

**Interfaces:**
- Consumes: `loadPublicPage`, `loadPublicSlots`, `requestCode`, `verifyCode`, `bookPublic`, `joinWaitlistPublic`. IP lido como em `src/app/api/c/[token]/route.ts`.

- [ ] **Step 1:** e2e: abrir `/s/<slug>` → escolher serviço → dia → horário → telefone → código (lido do port falso de teste) → nome e aniversário opcional → "Agendamento confirmado" ou "Aguardando o ok do estabelecimento"; sem horário nos 14 dias → "Entrar na lista de espera"; serviço com sinal → "Chame no WhatsApp" com link `wa.me`; slug inexistente ou desligado → 404.
- [ ] **Step 2:** Rodar. Esperado: FAIL.
- [ ] **Step 3:** Implementar conforme a prancha (4 passos numa tela, mobile primeiro, `noindex`, metadata com o nome do estabelecimento).
- [ ] **Step 4:** e2e → PASS em celular e desktop. `pnpm typecheck && pnpm lint`. Commit `feat(agendamento-online): página pública /s/<nome>`.

### Task 10: Fechamento do PR 2.2

**Files:**
- Modify: página de privacidade do site (parágrafo do agendamento público: telefone, nome, aniversário opcional, código pelo WhatsApp); `docs/modulos/agendamento-online.md` (nova); `docs/ROADMAP.md`

- [ ] **Step 1:** Texto da privacidade revisado pelo Fernando na thread.
- [ ] **Step 2:** `pnpm typecheck && pnpm lint && pnpm test` e e2e dos módulos → PASS.
- [ ] **Step 3:** Commit `docs(agendamento-online): privacidade e ficha do módulo`. Abrir **PR 2.2** rascunho com prints.

---

## Fora desta onda

- Sinal online no link (pré-reserva de 15 min + Mercado Pago): entrega 2b, plano próprio.
- Oferta automática para a lista de espera: só como opção futura.
- "Escolher profissional" no link: onda 3.
