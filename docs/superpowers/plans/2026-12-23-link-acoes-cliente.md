# Link do cliente: ações e informação do salão · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** no link `/s/<slug>`, o cliente lembrado remarca, troca serviço, pede cancelamento, chama no WhatsApp e vê endereço, expediente e contato.

**Architecture:** regras puras em `change-rules.ts`; gravação em `change.ts`, que acha o horário pelo cookie e reaproveita `moveAppointment`, `editAppointment` e `sendRescheduleNotice`. A leitura da página ganha os dados do salão. A tela ganha uma linha de ações e uma folha por ação.

**Tech Stack:** Next.js 16 (Server Actions), React 19, Drizzle/Postgres com RLS, vaul, Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-23-link-acoes-cliente-design.md` · Prancha: `Projetos/bubbly/prancha-link-acoes-cliente.html` (opção A)

## Global Constraints

- Execução em Sonnet, em worktree: `git worktree add ..\ayumi-link-acoes -b claude/link-acoes-cliente origin/main`. Copie para lá este plano e o desenho, que estão fora do git na pasta principal.
- `.env.local` é **produção**: testes só com `DATABASE_URL` de Postgres local `_test`.
- Migration em produção, merge e deploy só com OK direto do Fernando. PR nasce rascunho.
- Nenhuma dependência nova.
- O navegador nunca recebe id de agendamento, de cliente ou de estabelecimento, nem o token do aparelho.
- Ícones só de `components/ui/Icon.tsx`; ação em folha vaul com `repositionInputs={false}`; alvo de toque ≥ 44 px; campo ≥ 16 px; cor só por token.
- Textos em pt-BR, neutros ("o salão", "você"), sem travessão. Erros pelo catálogo `src/lib/errors.ts`.
- Log sem telefone completo, token ou texto de mensagem.
- Commits terminam com a linha de coautoria do Claude em vigor na sessão.

## Review Focus

1. Página aberta com horário velho (o salão remarcou nesse meio-tempo): a ação falha com `APPOINTMENT_CLOSED`, nada muda e a página se atualiza (Tasks 4 e 6).
2. O prazo de 24 h vence com a folha aberta: vira pedido, e a tela diz que é pedido, nunca "remarcado" (Tasks 4 e 6).
3. Horário fora da grade de 30 min (08:15): trocar serviço ainda calcula se cabe (Task 2).
4. WhatsApp do salão desconectado: remarcar vale mesmo assim (Task 4).
5. Salão sem endereço, telefone ou Instagram, e nome de serviço com 60 caracteres: nada vazio nem estourado em 375 px (Tasks 3 e 6).

## Files

| Arquivo | Papel |
|---|---|
| `src/db/migrations/0161_link_request.sql` (novo) | `appointments.link_request_at` |
| `src/features/public-booking/change-rules.ts` (novo) | O que o cliente pode fazer agora (puro) |
| `src/features/public-booking/change.ts` (novo) | Horários, opções e gravação das 3 ações |
| `src/features/public-booking/salon-info.ts` (novo) | Expediente e endereço em texto (puro) |
| `src/features/public-booking/home.ts`, `public.ts`, `otp.ts` | Dados a mais; exportar `bump` |
| `src/features/hours/free.ts`, `slots.ts` | Ignorar o próprio horário; `fitsAt` |
| `src/features/messaging/reschedule-send.ts`, `src/lib/errors.ts` | Aviso que mantém confirmado; `CHANGE_WHATSAPP` |
| `src/features/loose-requests/core.ts`, `messaging/inbound.ts`, `appointments/core.ts` | Alerta do pedido do link e limpeza da marca |
| `src/app/s/[slug]/NextAppointment.tsx`, `ChangeSheets.tsx`, `SalonInfo.tsx` (novos) | Tela |
| `src/app/s/[slug]/actions.ts`, `page.tsx`, `BookingFlow.tsx`, `ClientHomeCard.tsx`, `dates.ts` | Ligação |

---

### Task 1: Pedido do link no alerta do salão

**Files:** Create `src/db/migrations/0161_link_request.sql` · Modify `src/db/schema.ts`, `src/features/appointments/core.ts` (`SCHEDULE_RESET`), `src/features/loose-requests/core.ts`, `src/features/messaging/inbound.ts` · Test `tests/db/loose-requests.test.ts`

**Interfaces:**
- Produces: `appointments.linkRequestAt: Date | null`; `listLooseRequests` devolve o pedido do link com `body` montado; `linkRequestBody(intent: "cancel" | "reschedule", pref: DatePref): string` em `loose-requests/text.ts`.

- [ ] **Step 1: Testes que falham** em `tests/db/loose-requests.test.ts`. `askedByLink(cancel = false)` grava `status='reschedule_requested'`, `reply_at` e `link_request_at` = `now`, `cancel_asked_at` se `cancel`, senão `reschedule_pref_date='2026-11-12'` e `reschedule_pref_time='10:30'`; não cria mensagem.

```ts
it("pedido do link entra sem mensagem, com o dia pedido", async () => {
  await askedByLink();
  const [r] = await withTenant(T, (tx) => list(tx, now));
  expect(r).toMatchObject({ appointmentId: A, intent: "reschedule", body: "Pedido pelo link: quinta, 12/11, às 10:30" });
});
it("pedido de cancelar pelo link", async () => {
  await askedByLink(true);
  const [r] = await withTenant(T, (tx) => list(tx, now));
  expect(r).toMatchObject({ intent: "cancel", body: "Pedido pelo link: cancelar o horário" });
});
it("pedido do link vale mais que mensagem antiga e aparece com lembrete já enviado", async () => {
  await asked("cancel", "texto velho");
  await askedByLink();
  await admin`update appointments set reminder_sent_at = ${now.toISOString()} where id = ${A}`;
  const [r] = await withTenant(T, (tx) => list(tx, now));
  expect(r.intent).toBe("reschedule");
  expect(r.body).not.toContain("texto velho");
});
it("manter o horário limpa a marca do link", async () => {
  await askedByLink();
  expect(await withTenant(T, (tx) => keep(tx, A))).toBe(true);
  const [a] = await admin`select status, link_request_at from appointments where id = ${A}`;
  expect(a).toMatchObject({ status: "pending_confirmation", link_request_at: null });
});
```

- [ ] **Step 2:** `pnpm vitest run tests/db/loose-requests.test.ts` → FAIL (coluna inexistente).
- [ ] **Step 3: Migration.** Confirme que 0159 está livre em `origin/main` e nos PRs abertos (senão, o próximo livre; o plano dos chamados de suporte também pede 0159, fica com ele quem juntar primeiro). Conteúdo: comentário de rollback e `ALTER TABLE appointments ADD COLUMN link_request_at timestamptz;`. Confira que `app_user` já tem UPDATE na tabela inteira; se for por coluna, inclua o GRANT. Rode `pnpm db:migrate` no banco `_test`.
- [ ] **Step 4: Código.** Coluna no schema com comentário; `linkRequestAt: null` em `SCHEDULE_RESET`; em `inbound.ts`, os dois `update` que gravam `cancelAskedAt` (pedido solto, `step.kind === "loose"`, e resposta aplicada, `STATUS_FOR[applied]`) também gravam `linkRequestAt: null`. Em `listLooseRequests`, `left join lateral` e filtro `(a.link_request_at is not null or (a.reminder_sent_at is null and m.intent is not null))`; com a marca, a intenção vem de `cancel_asked_at` e o texto de `linkRequestBody` (usa `formatDatePref`). `keepLooseRequest` aceita `reminder_sent_at is null or link_request_at is not null` e limpa `linkRequestAt` e `cancelAskedAt`.
- [ ] **Step 5:** o comando do Step 2 mais `tests/db/loose-request-inbound.test.ts tests/db/reschedule.test.ts` → PASS.
- [ ] **Step 6: Commit** `feat(link): pedido do cliente pelo link entra no alerta do salão`

---

### Task 2: Regras puras e horários livres do próprio atendimento

**Files:** Create `src/features/public-booking/change-rules.ts` · Modify `src/features/hours/slots.ts`, `src/features/hours/free.ts` · Test `tests/unit/public-change-rules.test.ts`, `tests/unit/fits-at.test.ts`, `tests/db/free-slots-ignore.test.ts`

**Interfaces — Produces:**

```ts
// change-rules.ts
export const MAX_CHANGES_PER_HOUR = 5;
export type ChangeFacts = {
  status: "pending_confirmation" | "confirmed" | "reschedule_requested";
  awaitingOwner: boolean; onHold: boolean; cancelAsked: boolean;
  startsAt: Date; noticeHours: number; needsOk: boolean;
  paidCents: number; depositRequested: boolean; packaged: boolean;
  serviceCount: number; adjusted: boolean; // desconto, adicional ou promoção
  otherServices: number; hasPhone: boolean;
};
export type ClientActions = {
  reschedule: "now" | "request" | null;
  swap: "now" | "whatsapp" | null;
  cancel: boolean;
};
export function clientActions(f: ChangeFacts, now: Date): ClientActions;
// slots.ts
export function fitsAt(a: { date: string; day: Day; time: string; durationMin: number; busy: Busy[] }): boolean;
// free.ts: args ganham professionalId?: string; ignoreId?: string
```

- [ ] **Step 1: Testes que falham.** `base` = confirmado, faltam 48 h, `noticeHours` 24, `otherServices` 2, `hasPhone` true, `serviceCount` 1, resto falso ou 0.

```ts
expect(clientActions(base, now)).toEqual({ reschedule: "now", swap: "now", cancel: true });
expect(at(24 * 60)).toMatchObject({ reschedule: "now", swap: "now" });           // exatamente 24 h (em minutos)
expect(at(24 * 60 - 1)).toMatchObject({ reschedule: "request", swap: "whatsapp" });
expect(w({ needsOk: true })).toEqual({ reschedule: "request", swap: "whatsapp", cancel: true });
for (const f of [{ paidCents: 1 }, { depositRequested: true }, { packaged: true }, { serviceCount: 2 }, { adjusted: true }])
  expect(w(f)).toMatchObject({ reschedule: "now", swap: "whatsapp" });
expect(w({ packaged: true, hasPhone: false }).swap).toBeNull();
expect(w({ otherServices: 0 }).swap).toBeNull();
for (const f of [{ awaitingOwner: true }, { onHold: true }])
  expect(w(f)).toEqual({ reschedule: null, swap: null, cancel: false });
expect(w({ status: "reschedule_requested" })).toEqual({ reschedule: "request", swap: "whatsapp", cancel: true });
expect(w({ status: "reschedule_requested", cancelAsked: true }).cancel).toBe(false);
```

`fitsAt`, expediente 09:00 às 18:00 com pausa 12:00 às 13:00: `09:15` + 60 min cabe; `11:30` + 60 não; `17:30` + 60 não; `17:00` + 60 cabe; ocupado 10:00 às 11:00 com `09:15` + 60 não; dia fechado não.

`free-slots-ignore` (Postgres): horário de 60 min às 10:00; sem `ignoreId`, 10:00 e 10:30 não vêm; com `ignoreId`, vêm. Com `professionalId` da segunda profissional, valem a agenda e o expediente dela.

- [ ] **Step 2:** `pnpm vitest run tests/unit/public-change-rules.test.ts tests/unit/fits-at.test.ts tests/db/free-slots-ignore.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** Em `loadFreeSlots`, `professionalId ?? firstProfessionalId`; `ignoreId` sai só dos agendamentos. Sem os argumentos novos, nada muda para quem já chama.
- [ ] **Step 4:** mesmo comando mais `tests/db/public-book.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(link): regras do que o cliente pode mudar no horário`

---

### Task 3: Dados do início e do salão

**Files:** Create `src/features/public-booking/salon-info.ts` · Modify `home.ts`, `public.ts` · Test `tests/unit/salon-info.test.ts`, `tests/db/public-home.test.ts`, `tests/db/public-booking-read.test.ts`

**Interfaces:**
- Consumes: `clientActions`, `ChangeFacts` (Task 2); `linkRequestAt` (Task 1).
- Produces:

```ts
// salon-info.ts
export type SalonInfo = {
  todayText: string;                          // "Atende hoje até 18:00" | "Hoje não atende"
  hours: { days: string; time: string }[];    // { days: "Seg a sáb", time: "09:00 às 18:00" }
  area: string | null;                        // "Centro, São José dos Campos"
  instagram: string | null;                   // sem @
  noticeHours: number;
};
export function mergeWeeks(weeks: Day[][]): Day[];
export function hoursLines(week: Day[]): SalonInfo["hours"];
export function todayText(week: Day[], now: Date): string;
// home.ts
export type NextAppointment = {
  date: string; time: string; service: string; durationMin: number; priceCents: number;
  state: "confirmed" | "pending" | "awaiting" | "paying" | "asked_reschedule" | "asked_cancel";
  asked: { date: string; time: string | null } | null;
  actions: ClientActions;
  depositAtRisk: number;                      // centavos pagos que podem ficar com o salão; 0 = sem aviso
};
// ClientHome: next: NextAppointment | null; address: string | null (linha pronta de tenants.address)
// PublicPage ganha info: SalonInfo
export async function findNext(tx: Tx, tenantId: string, clientId: string, now: Date): Promise<NextRow | null>;
```

`NextRow` é interno do servidor: `{ id, professionalId, serviceId, startsAt, endsAt, bufferMin, service, priceCents, status, linkRequestAt, prefDate, prefTime, cancelAskedAt, facts: ChangeFacts }`. É a fonte única para a tela e para a gravação da Task 4.

- [ ] **Step 1: Testes que falham.**
  - `hoursLines`: seg a sáb iguais → `[{ days: "Seg a sáb", time: "09:00 às 18:00" }]`; sábado até 13:00 → duas linhas; ter e qui → `"Ter"` e `"Qui"`; tudo fechado → `[]`. Domingo vem por último.
  - `mergeWeeks`: 09:00 às 17:00 e 10:00 às 19:00 → 09:00 às 19:00; dia só de uma vale o dela.
  - `todayText`: antes de fechar → `"Atende hoje até 18:00"`; depois de fechar ou dia fechado → `"Hoje não atende"`.
  - `public-home`: atualizar o `toEqual` do próximo horário para o formato novo; chaves de `next` = `actions, asked, date, depositAtRisk, durationMin, priceCents, service, state, time`; as de `home` ganham `address`. Um caso por `state`. `depositAtRisk` = valor pago só com prazo vencido e `late_cancel_keeps_deposit`; senão 0.
  - `public-booking-read`: `info.area` sem rua nem número; o JSON de `loadPublicPage` não contém a rua; sem endereço, `area` é null.
- [ ] **Step 2:** `pnpm vitest run tests/unit/salon-info.test.ts tests/db/public-home.test.ts tests/db/public-booking-read.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** `state`, nesta ordem: `awaitingOwner` → awaiting; `publicHoldUntil > now` → paying; `reschedule_requested` com `cancelAskedAt` → asked_cancel; `reschedule_requested` → asked_reschedule; `confirmed`; senão pending. `asked` só em asked_reschedule com `reschedule_pref_date`. `service` usa `serviceLabel`; `durationMin` = fim menos início. `otherServices` conta `bookableFor(tx, professionalId)` com `publicVisible`, sem `depositRequired`, diferentes do atual, com preço e duração iguais aos do catálogo base; exporte como `swapCandidates(tx, row)` em `home.ts`, usado também na Task 4. O expediente vem de `mergeWeeks` sobre as profissionais ativas.
- [ ] **Step 4:** mesmo comando → PASS.
- [ ] **Step 5: Commit** `feat(link): dados do horário e do salão na página do cliente`

---

### Task 4: Gravar remarcação, troca e pedido de cancelamento

**Files:** Create `src/features/public-booking/change.ts` · Modify `src/features/public-booking/otp.ts` (exportar `bump`), `src/features/messaging/reschedule-send.ts`, `src/lib/errors.ts`, `src/app/s/[slug]/actions.ts` · Test `tests/db/public-change.test.ts`, `tests/db/reschedule-notice.test.ts`

**Interfaces:**
- Consumes: `findNext`, `swapCandidates` (Task 3); `clientActions`, `fitsAt`, `loadFreeSlots({ professionalId, ignoreId })` (Task 2).
- Produces:

```ts
export type Seen = { date: string; time: string };  // o horário que a pessoa está vendo
export type ChangeDeps = {
  portFor: (tenantId: string) => Promise<MessagingPort | null>;
  push: ReturnType<typeof pushFromEnv>;
};
type Who = { device?: string; seen: Seen };
export function loadChangeSlots(slug: string, who: Who, now: Date): Promise<ActionResult<{ date: string; times: string[] }[]>>;
export function loadSwapOptions(slug: string, who: Who, now: Date):
  Promise<ActionResult<{ id: string; name: string; priceCents: number; durationMin: number; fits: boolean }[]>>;
export function reschedulePublic(slug: string, input: Who & { date: string; time: string }, now: Date, deps?: ChangeDeps):
  Promise<ActionResult<{ outcome: "moved" | "requested" }>>;
export function swapServicePublic(slug: string, input: Who & { serviceId: string }, now: Date, deps?: ChangeDeps): Promise<ActionResult>;
export function requestCancelPublic(slug: string, input: Who, now: Date, deps?: ChangeDeps): Promise<ActionResult>;
// actions.ts (o cookie entra no servidor; `seen` vem da tela, validado com zod)
loadChangeSlotsAction(slug, seen) · loadSwapOptionsAction(slug, seen) · rescheduleAction({ slug, seen, date, time })
swapServiceAction({ slug, seen, serviceId }) · requestCancelAction({ slug, seen })
```

- [ ] **Step 1: Testes que falham**, com o molde de `tests/db/public-book.test.ts` e porta e push falsos que guardam as chamadas:
  1. Dentro do prazo: `moved`; `starts_at` novo; mesma duração, serviço, valor e profissional; `status = 'confirmed'`; 1 aviso no WhatsApp; 1 push "Maria remarcou pelo link".
  2. Faltando 23 h: `requested`; `starts_at` igual; `status = 'reschedule_requested'`; pref com dia e hora, `reschedule_pref_at` = agora e período null; `link_request_at` = agora; `cancel_asked_at` null; nenhum WhatsApp; push "Maria quer remarcar".
  3. `public_needs_ok = true`: `requested`.
  4. Horário ocupado por outra pessoa: `SLOT_TAKEN`, nada muda. Fora da janela do link: `SLOT_TAKEN`. O mesmo dia e hora de agora: `VALIDATION`, campo `time`, e esse horário não vem em `loadChangeSlots`. Reserva da agenda no lugar (`SLOT_RESERVED`): sai como `SLOT_TAKEN`.
  5. `seen` diferente do próximo horário: `APPOINTMENT_CLOSED` nas três ações, nada muda.
  6. Aparelho inválido ou de outro estabelecimento: `TICKET_INVALID`.
  7. `portFor` devolve null ou lança, ou o envio falha por rede: ainda `moved` e `confirmed`, com `reschedule_notice_at` null (o worker não reabre a confirmação). Horário novo já na janela do 1º lembrete: o aviso sai sem as opções 1/2/3.
  8. Troca no mesmo início 09:15: serviço, valor e fim novos; status mantido; push "Maria trocou o serviço pelo link".
  9. Troca que não cabe: `SLOT_TAKEN`. Com valor pago, pacote ou dois serviços: `CHANGE_WHATSAPP`. Serviço escondido, com sinal ou que a profissional não faz: `NOT_FOUND`, campo `serviceId`.
  10. Cancelar: `reschedule_requested`, `cancel_asked_at` e `link_request_at` = agora, pref limpa, `starts_at` igual, push "Maria quer cancelar". De novo: `APPOINTMENT_CLOSED`.
  11. 6ª mudança na mesma hora: `LINK_RATE_LIMITED`, nada muda.
  12. `awaiting_owner` ou reserva de pagamento: `APPOINTMENT_CLOSED` nas três.
- [ ] **Step 2:** `pnpm vitest run tests/db/public-change.test.ts` → FAIL.
- [ ] **Step 3: Implementar.** Ordem em toda gravação: `tenantBySlug` → transação curta só com `deviceIdentity` (dá o telefone) → limite → transação de gravação: `lockTenant` → `matchClients` → `findNext` → conferir `seen` → `clientActions` → conferir horário → gravar. Depois do commit: aviso, Google (`syncAppointmentSafe`) e push; cada um falha sozinho e só registra log.
  - Limite: `bump("change:<tenant>:<telefone canônico>", now)`, com o mesmo cálculo de telefone canônico de `requestCode`, sempre fora de transação (`bump` usa outra conexão e travaria o pool). Passou do limite: `LINK_RATE_LIMITED`, que já existe; o texto de `CODE_RATE_LIMITED` fala de código.
  - Erros: criar `CHANGE_WHATSAPP: "Para mudar este horário, chame o estabelecimento no WhatsApp."` (`NEEDS_WHATSAPP` fala de sinal). De `moveAppointment` e `editAppointment`: `NOT_ALLOWED` vira `APPOINTMENT_CLOSED`; `SLOT_RESERVED` vira `SLOT_TAKEN`.
  - Remarcar na hora: `moveAppointment(tx, tenantId, id, startsAt, endsAt, "now")`, depois do commit `sendRescheduleNotice` (veja `reschedule-offers/answer.ts`). A pessoa escolheu o horário, então já está confirmado: grave `status = 'confirmed'` na mesma transação da mudança e dê a `sendRescheduleNotice` um último parâmetro `opts: { confirmed?: boolean } = {}`. Com `confirmed`, o reset grava `{ ...SCHEDULE_RESET, status: "confirmed" }`, `a.status` acompanha (assim `asFirstReminder` dá false) e a falha temporária não volta para a fila, porque a pessoa já viu a confirmação na tela. Sem o parâmetro, nada muda para quem já chama.
  - Trocar: `editAppointment` com a mesma data e hora, `notice = "skip"`; antes, `fitsAt` com duração mais intervalo do serviço novo, ignorando o próprio horário.
  - Porta padrão: `e2eFakeWhatsappFile()` → porta falsa; senão `loadWaTenant` + `messagingForTenant`, como `notifyReschedule`.
  - Push: `url` `/pendencias` nos pedidos e `publicBookingUrl(startsAt)` nas mudanças; `tag` `link-change-<id>`.
- [ ] **Step 4:** mesmo comando mais `tests/db/public-otp.test.ts tests/db/reschedule-notice.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(link): cliente remarca, troca serviço e pede cancelamento`

---

### Task 5: Tela do horário e do salão

**Files:** Create `src/app/s/[slug]/NextAppointment.tsx`, `src/app/s/[slug]/SalonInfo.tsx` · Modify `ClientHomeCard.tsx`, `BookingFlow.tsx`, `page.tsx`, `dates.ts` · Test `tests/unit/public-next-appointment.test.tsx`

**Interfaces:**
- Consumes: `NextAppointment`, `SalonInfo`, `ClientHome.address` (Task 3); `mapsUrl` de `features/salon/address`.
- Produces:

```tsx
export type ChangeKind = "reschedule" | "swap" | "cancel";
<NextAppointment next={NextAppointment} contactPhone={string | null} address={string | null} busy={boolean} onChange={(k: ChangeKind) => void} />
<SalonInfoCard info={SalonInfo} address={string | null} />
export function shortWhen(date: string, time: string): string; // dates.ts: "ter, 29/12 às 10:30"
```

`whatsappLink` sai de `BookingFlow.tsx` para `dates.ts`, sem mudar.

- [ ] **Step 1: Testes que falham** (Testing Library):
  - Confirmado, com telefone e endereço: "Remarcar", "Trocar serviço", "WhatsApp", "Como chegar" e "Pedir cancelamento" visíveis.
  - `actions` vazias, sem telefone e sem endereço: nenhuma ação e nenhum contêiner vazio.
  - Link do WhatsApp com o texto `Oi! É sobre meu horário de sáb, 26/12 às 08:30.`
  - `swap: "whatsapp"`: "Trocar serviço" é link com `Oi! Quero trocar o serviço do meu horário de sáb, 26/12 às 08:30.`
  - Textos das seis situações, iguais aos do desenho.
  - `SalonInfoCard`: sem endereço mostra `area`; com endereço mostra a linha completa e o link do mapa; sem nenhum dado não renderiza; `noticeHours` 0 esconde a linha do prazo.
- [ ] **Step 2:** `pnpm vitest run tests/unit/public-next-appointment.test.tsx` → FAIL.
- [ ] **Step 3: Implementar** conforme a opção A da prancha. Ícones: `reschedule`, `scissors`, `chat`, `map`, `clock`, `alert`; para o Instagram use `external` se não houver um próprio. Ações em grade de colunas iguais pela quantidade visível. O topo mostra `todayText`. Links externos com `target="_blank" rel="noopener noreferrer"`.
- [ ] **Step 4:** mesmo comando → PASS; `pnpm typecheck` limpo.
- [ ] **Step 5: Commit** `feat(link): ações à vista e informação do salão`

---

### Task 6: Folhas das ações, ponta a ponta

**Files:** Create `src/app/s/[slug]/ChangeSheets.tsx` · Modify `BookingFlow.tsx` · Test `tests/e2e/link-acoes.spec.ts`

**Interfaces:**
- Consumes: actions da Task 4; `ChangeKind`, `shortWhen` (Task 5).
- Produces: `<ChangeSheets slug kind={ChangeKind | null} next contactPhone onClose onDone={(message: string) => void} />`. `onDone` fecha, mostra a faixa de sucesso acima do cartão e chama `router.refresh()`; `BookingFlow` passa a acompanhar `home` novo vindo do servidor.

- [ ] **Step 1: E2E que falha**, no molde de `agendamento-online.spec.ts` (mesmo `seed`, com um segundo serviço sem sinal, "Hidratação", 60 min, R$ 80,00):
  1. Remarcar daqui a 3 dias → "Pronto, seu horário foi remarcado." e a data nova no cartão.
  2. Horário daqui a 5 h → botão "Pedir para remarcar"; depois, "Pedido enviado. Seu horário atual continua reservado até o salão responder." e o cartão com "Você pediu".
  3. Trocar para Hidratação → "Pronto, seu serviço foi trocado." e R$ 80,00 no cartão.
  4. Cancelar → "Remarcar em vez de cancelar" abre a folha de remarcar; "Pedir cancelamento" → "Pedido enviado. O salão vai responder no seu WhatsApp." e "Você pediu para cancelar".
  5. Horário mudado no banco com a folha aberta → mensagem de `APPOINTMENT_CLOSED` e o cartão com a data real.
  6. Horário escolhido ocupado no banco antes de confirmar → "Esse horário acabou de ser ocupado. Seu horário de … continua valendo." e a lista atualizada.
  7. Visita sem cookie: sem ações e sem a rua na página; bairro e cidade aparecem.
- [ ] **Step 2:** `pnpm test:e2e tests/e2e/link-acoes.spec.ts` → FAIL.
- [ ] **Step 3: Implementar** as folhas como na prancha, com `sheetClass` e `SHEET_SCROLL`.
  - Remarcar: dias, horários, resumo "de → para" e botão "Remarcar para ter, 29/12 às 10:30" (ou "Pedir para remarcar" em `request`). A mensagem final segue o `outcome` do servidor, não o modo da tela. Sem horário livre: "Nenhum horário livre nos próximos dias." com o WhatsApp.
  - Trocar: o que não cabe fica desabilitado com "não cabe neste horário"; resumo do valor e do novo fim.
  - Cancelar: aviso do sinal só com `depositAtRisk > 0`: "Você já pagou R$ 27,00. Pela regra do salão, esse valor pode não ser devolvido."
  - Toda folha tem carregando, erro com saída e botão travado durante o envio.
- [ ] **Step 4:** mesmo comando mais `tests/e2e/agendamento-online.spec.ts`, em celular e desktop → PASS.
- [ ] **Step 5:** prints em 375, 768 e 1280 px, com nome de serviço de 60 caracteres e salão sem dados; rode `webcode-design-review` e corrija o que ela apontar.
- [ ] **Step 6: Commit** `feat(link): folhas de remarcar, trocar serviço e cancelar`

---

### Task 7: Documentação e PR

**Files:** Modify `docs/modulos/agendamento-online/pagina-publica.md`, `docs/modulos/agendamento-online.md`

- [ ] **Step 1:** registrar na ficha: regra do "na hora", `Seen` no lugar de id, `link_request_at`, endereço só para identificado, limite por hora. Corrigir as frases que descrevem o `next` antigo.
- [ ] **Step 2:** em paralelo, `pnpm typecheck`, `pnpm lint` e `pnpm test` → tudo verde. Depois `graphify update .`.
- [ ] **Step 3:** revisão com `security-audit` nos arquivos públicos (`change.ts`, `actions.ts`, `home.ts`, `public.ts`): RLS, dado que chega ao navegador, log.
- [ ] **Step 4: Commit** `docs(link): ações do cliente no horário`, push e PR rascunho com os prints. Descrição: a migration entra no deploy e precisa do OK do Fernando; web e worker são publicados juntos.
