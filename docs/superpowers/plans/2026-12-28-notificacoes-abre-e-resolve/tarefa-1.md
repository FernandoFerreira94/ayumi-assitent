# Tarefa 1: detalhe do aviso e regra das ações

**Files**
- Modify: `src/features/recent-actions/store.ts`, `src/features/notifications/core.ts`, `src/features/notifications/actions.ts`
- Create: `src/features/notifications/detail.ts` (servidor), `src/features/notifications/acoes.ts` (puro)
- Test: `tests/unit/aviso-acoes.test.ts`, `tests/unit/notifications.test.ts`, `tests/db/aviso-detail.test.ts`

**Produces**
```ts
// recent-actions/store.ts
export type AppointmentView = NonNullable<RecentAction["appointment"]>;
export async function loadAppointmentView(tx: Tx, me: Actor, id: string, now: Date): Promise<AppointmentView | null>; // null se canAs(me,"agenda.edit",professionalId) falhar

// notifications/core.ts: Aviso ganha
appointmentId?: string; // noreply-*, public-*, agenda-*
intent?: "confirm" | "cancel" | "reschedule"; // message-*

// notifications/detail.ts
export type AvisoDetail = { appointment: AppointmentView | null; toldAt: string | null; message: string | null;
  asked: { date: string; time: string } | null; durationMin: number; readOnly: boolean };
// notifications/actions.ts
export async function loadAvisoDetail(ref: { appointmentId: string } | { clientId: string }): Promise<ActionResult<AvisoDetail>>;

// notifications/acoes.ts
export type AcaoId = "confirmar" | "pedir" | "aceitar" | "escolher" | "remarcar" | "whatsapp" | "editar" | "cancelar"
  | "aprovar" | "recusar" | "oferecer" | "agendar" | "ir" | "desfazer";
export type Acoes = { principal: { id: AcaoId; label: string } | null; outras: AcaoId[] };
export function avisoAcoes(aviso: Aviso, detail: AvisoDetail | null): Acoes;
export function avisoFatos(detail: AvisoDetail, now: Date): { label: string; value: string }[];
```
`asked` só vem quando o horário pedido está livre: use a opção com `exact` de `loadRescheduleOptions(id)`. `message` = última mensagem recebida ligada ao horário. Por `clientId`, o horário é o `messages.appointmentId` da última mensagem recebida não lida com `intent`; sem ele, `appointment: null`. `toldAt` = o mais novo entre `reminder_sent_at` e `nudge_sent_at`.

- [ ] **1. Testes puros** (`aviso-acoes.test.ts`), um por linha da tabela do spec, mais:
  - não respondeu, sem telefone: `outras` igual a `["remarcar","cancelar"]`
  - quer remarcar com `asked` amanhã 15h: `principal.label === "Aceitar amanhã, 15h"`; com `asked: null`: `{ id: "escolher", label: "Escolher horário" }` e `outras` sem `remarcar`
  - `readOnly: true`: `{ principal: null, outras: [] }`, menos quando o principal é `ir`
  - `appointment: null` em `message-*`: principal `{ id: "whatsapp", label: "Abrir conversa" }`, `outras: []`
  - status `cancelled`: só `whatsapp`; status `done`: só `editar` e `whatsapp`
  - `avisoFatos`: rótulos na ordem Serviço, Horário ("hoje, 10h às 10h40"), Valor ("R$ 50,00 a receber"; some com 0), Aviso enviado, Mensagem; vazio não aparece.
- [ ] **2. Rodar:** `pnpm vitest run tests/unit/aviso-acoes.test.ts`. Esperado: falha por módulo inexistente.
- [ ] **3. Implementar** `acoes.ts` e os campos novos em `core.ts`; em `notifications.test.ts` conferir `appointmentId` e `intent`. Trocar os textos "Toque para ver…" dos avisos: `noreply` vira `Hoje às 10:00. Falta confirmar.` (com o dia de verdade; o push do celular não muda).
- [ ] **4. Teste de banco** (`bash scripts/test-db-nuvem.sh` antes): traz o detalhe do não respondeu; por cliente acha o horário da mensagem; mensagem sem horário devolve `appointment: null`; profissional pedindo horário de outra recebe `FORBIDDEN`; horário de outro estabelecimento, `NOT_FOUND`; id inválido, `VALIDATION`; `readOnly` conforme a conta.
- [ ] **5. Implementar** `loadAppointmentView`, `detail.ts` e a action (zod, `requireTenant`, `withTenant`).
- [ ] **6. Rodar** os três arquivos: tudo passa. **Commit:** `feat(sino): detalhe do aviso e regra das ações`.
