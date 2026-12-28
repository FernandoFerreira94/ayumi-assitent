# Conferir antes de confirmar: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** antes de uma ação importante, mostrar o resumo completo (quem, serviço, quando, valor, o que acontece) e só agir no último botão.

**Architecture:** uma peça de tela, `Conferencia`, substitui as perguntas de hoje, em Liquid Glass na conta com a chave e no visual atual nas outras. O efeito em dinheiro vem de um ensaio no servidor: a função que grava de verdade roda numa transação que é desfeita, então o valor mostrado é o que seria gravado. O resumo leva um selo; se algo mudou até o toque final, nada é feito.

**Tech Stack:** Next 16, React 19, Tailwind 4, vaul, Drizzle/Postgres, Vitest, Playwright. Sem dependência nova e sem migration.

**Spec:** `docs/superpowers/specs/2026-12-26-conferencia-design.md` (hoje em `Projetos/bubbly/2026-12-26-conferencia-design.md`; a Task 1 copia). Prancha: `Projetos/bubbly/prancha-conferencia.html`.

## Global Constraints

- Aprovado em 26/12/2026: opção A no Agendar, listas da prancha e Liquid Glass do sistema.
- Nada muda nem é enviado antes do último botão. Ele ignora toques nos primeiros 500 ms depois de ficar disponível. O foco começa em "Voltar".
- "Avisar no WhatsApp" nasce desmarcada. Só aparece com telefone e horário futuro; no cancelar e no recusar, também só com o aviso ligado em Ajustes.
- Profissional só aparece em conta com 2 ou mais ativos.
- Pergunta que já existe é trocada, nunca somada. Exceção: trocar a reserva de outro cliente (`ReservedAsk`) continua separada.
- Desfazer não abre conferência, salvo o do arraste quando o cliente já foi avisado.
- Fora: cancelar assinatura, Últimas ações, ações do cliente no link público, `EditDetailsSheet`, "Manter horário" do pedido de remarcar.
- Ler `docs/regras-ui.md` e `docs/modulos/liquid-glass.md`. Toque de 44 px, texto pt-BR com gênero neutro. Sem a chave, o motor de vidro não é baixado.
- Execução em Sonnet, em branch e worktree próprios (`claude/conferencia-acoes`, a partir de `origin/main`). Merge só com OK do Fernando.

## Review Focus

1. **Concluído que vira cancelado ou falta:** a baixa automática é anulada antes do acerto. O resumo não pode dizer que esse valor vira crédito (Task 2).
2. **Sinal pago com a conferência aberta:** o destino do dinheiro muda; nada é feito e os dados são recarregados (Tasks 2 e 3).
3. **Sem internet ao abrir ou confirmar:** a tela oferece "Tentar de novo" e não fica com o botão girando (Tasks 1 e 3).
4. **Toque duplo em "Continuar" no agendar:** o botão final nasce no mesmo lugar e não pode agendar (Task 6).
5. **Lista longa em 320 px:** 50 atendimentos rolam por dentro e os botões continuam à vista (Tasks 1 e 7).

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/components/ui/Conferencia.tsx` (novo) | a tela: linhas, lista, efeitos, caixa, botões |
| `src/lib/use-armado.ts` (novo) | trava de 500 ms |
| `src/features/conferencia/server.ts` (novo) | ensaio, dados e selo, dentro da transação |
| `src/features/conferencia/actions.ts` (novo) | leituras chamadas pela tela |
| `src/features/conferencia/texto.ts` (novo) | monta linhas e efeitos; puro |
| `src/features/conferencia/useConferencia.ts` (novo) | carregar, falhar, tentar de novo |

---

# Parte 1: Calendário (PR 1)

### Task 1: A tela `Conferencia`

**Files:** Create `src/components/ui/Conferencia.tsx`, `src/lib/use-armado.ts`, `tests/unit/conferencia.test.tsx`. Copy spec e plano para `docs/superpowers/specs` e `docs/superpowers/plans`.

**Interfaces, Produces:**
```ts
export type Linha = { label: string; value: string; antes?: string };              // antes = riscado
export type Item = { id: string; titulo: string; detalhe: string; valor?: string };
export type Efeito = { texto: string; tom: "info" | "ok" | "wait" | "fail" };
export function Conferencia(p: {
  open: boolean;
  nested?: boolean;                       // aberta por cima de outra folha (Drawer.NestedRoot)
  titulo: string;
  estado?: "loading" | "error" | "ready"; // padrão "ready"
  erro?: string;                          // texto do estado "error"
  aviso?: string;                         // "Esse horário mudou…", role="alert"
  linhas?: Linha[];
  itens?: Item[];
  efeitos: Efeito[] | ((marcada: boolean) => Efeito[]);
  caixa?: string;                         // rótulo; ausente = sem caixa
  confirmar: string;
  ocupado?: boolean;
  ocupadoLabel?: string;
  danger?: boolean;
  onConfirm: (marcada: boolean) => void;
  onBack: () => void;                     // Voltar, fechar, Esc e toque fora
  onRetry?: () => void;
}): React.ReactNode;
/** Devolve uma função: true quando já passaram 500 ms desde que `pronto` ficou verdadeiro. */
export function useArmado(pronto: boolean): () => boolean;
```

- [ ] **Step 1: Testes que falham** (relógio falso, com `performance` incluído):
```ts
it("toque antes de 500 ms não confirma; depois confirma uma vez", …)   // 499 ms: 0 chamadas; 500 ms: 1
it("a trava conta de quando fica pronta, não de quando abre", …)       // loading 2 s → ready → clique em 100 ms: 0
it("foco começa no Voltar; Esc chama onBack e não onConfirm", …)
it("carregando: botão final desligado", …)
it("error mostra Tentar de novo e não mostra o botão final", …)
it("caixa nasce desmarcada em cada abertura e troca os efeitos", …)    // marca, fecha, reabre: desmarcada
it("ocupado: botão final e Voltar desligados, Esc não fecha", …)
it("50 itens: lista com rolagem própria, botões fora dela", …)
it("sem a chave não há data-glass-host; com a chave há, e o papel e o nome são iguais", …)
```
- [ ] **Step 2:** `pnpm vitest run tests/unit/conferencia.test.tsx`. Esperado: FAIL, módulo não existe.
- [ ] **Step 3: Implementar.** Moldura igual à de `ReservedAsk.tsx`: `useSheetSide`, `sheetClass`, `folha-solta z-60` + `GlassFill kind="clear" parado` + X quando `useSurfaceGlass()` e no celular; `sheet z-60` nos outros casos; painel à direita no computador. `role="alertdialog"` com o título como nome. `flex flex-col` com `max-h-[min(86dvh,…)]`: só linhas e itens rolam (`overscroll-contain`), efeitos, caixa e botões ficam fixos. Caixa e cores iguais às de `NotifyAsk`. O corpo monta só com `open`, para a caixa zerar.
- [ ] **Step 4:** mesmo comando: PASS. Commit `feat(conferencia): tela de conferência`.

### Task 2: Ensaio e selo no servidor

**Files:** Create `src/features/conferencia/server.ts`, `actions.ts`, `tests/db/conferencia.test.ts`. Modify `src/features/appointments/actions.ts` (`updateStatus`, `rescheduleAppointment`, `editAppointmentAction`), `src/lib/errors.ts`.

**Interfaces, Produces:**
```ts
// server.ts
/** Roda `fn` num savepoint e sempre desfaz. Devolve o resultado de `fn`. */
export async function ensaio<T>(tx: Tx, fn: (sp: Tx) => Promise<T>): Promise<T>;
export type Horario = {
  id: string; clientName: string; service: string; professional: string | null;
  startsAt: string; endsAt: string; status: Status; priceCents: number; paidCents: number;
  awaitingOwner: boolean; hasPhone: boolean; cancelNoticeOn: boolean;
};
export async function lerHorario(tx: Tx, id: string): Promise<Horario | null>;  // trava a linha (for update)
export function seloDe(h: Horario, wallet: Outcome | null): string;             // status, começo, fim, serviço, valor, pago, toCredit, retained, sessionBack
export type ConferenciaHorario = { horario: Horario; wallet: Outcome | null; selo: string };
// actions.ts
export async function conferirHorario(id: string, para: "confirmed" | "cancelled" | "no_show"): Promise<ActionResult<ConferenciaHorario>>;
// assinaturas que mudam
updateStatus(id, status, notifyClient = false, selo?: string)
rescheduleAppointment(id, date, time, durationMin, notifyClient, replace, isUndo, professionalId, seenStart?: string)  // ISO do começo mostrado
editAppointmentAction({ …, seenStart?: string })
```
Erro novo: `CHANGED: "Esse horário mudou enquanto a tela estava aberta. Confira os dados novos."`

- [ ] **Step 1: Testes de banco que falham** (salão com sinal de 30%, atendimento de 9000, montagem de `tests/db/wallet.test.ts`):
```ts
it("conferir não grava nada", …)                        // status, client_ledger e appointment_events iguais antes e depois
it("cancelar com antecedência: 3000 pagos viram crédito, igual ao gravado", …) // wallet do ensaio toEqual o de updateStatus
it("falta: sinal fica conforme Ajustes, igual ao gravado", …)
it("pacote: sessionBack true ao cancelar", …)
it("concluído com baixa automática: wallet null", …)    // Review Focus 1
it("sinal pago depois do resumo: CHANGED e nada muda", …)
it("horário movido depois do resumo: CHANGED em cancelar, arrastar e editar", …)
it("sem selo (Desfazer): funciona como hoje", …)
it("profissional não confere horário de outra: FORBIDDEN; outro salão: NOT_FOUND", …)
it("um profissional ativo: professional null; dois: o nome", …)
```
- [ ] **Step 2:** `pnpm vitest run tests/db/conferencia.test.ts` com o Postgres local `_test` do `AGENTS.md`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** `conferirHorario` usa `writableOrReadOnly`, `mayEditAppointments` e `ensaio(tx, sp => setStatus(sp, id, para, now, userId, false))`. O Google não é chamado. Em `updateStatus` com `selo`: na mesma transação, `lerHorario`, `setStatus`, comparar `seloDe` e, se diferente, lançar `RollbackWith(fail("CHANGED"))`. `seenStart` é comparado depois de travar a linha e antes de mover.
- [ ] **Step 4:** mesmo comando, mais `tests/db/wallet.test.ts`: PASS. Commit `feat(conferencia): ensaio no servidor e selo`.

### Task 3: Cancelar, Faltou e Confirmar no cartão

**Files:** Create `src/features/conferencia/texto.ts`, `useConferencia.ts`, `tests/unit/conferencia-texto.test.ts`. Modify `AppointmentCard.tsx`, `tests/unit/atendimento-vidro.test.tsx`, `tests/e2e/{agenda,agenda-dia,pagamento,vidro-atendimento}.spec.ts`.

**Interfaces, Produces:**
```ts
// texto.ts
export function linhasDoHorario(h: Horario): Linha[]; // Cliente, Serviço, Profissional, Quando, Valor, Já pago (só se > 0)
export function efeitosDoStatus(para: "confirmed" | "cancelled" | "no_show", h: Horario, w: Outcome | null): Efeito[];
export function podeAvisar(h: Horario, now: Date): boolean; // telefone e futuro
// useConferencia.ts
export function useConferencia<T>(ler: (() => Promise<ActionResult<T>>) | null):
  { estado: "loading" | "error" | "ready"; dados: T | null; erro?: string; recarregar: () => void };
```

Textos (Ana, 3000 pagos):

| Ação | Título e botão | Efeito |
|---|---|---|
| Cancelar | "Cancelar este horário?" / "Cancelar horário" (danger) | `fail` "O horário fica livre." + "R$ 30,00 viram crédito para Ana." ou "O sinal de R$ 30,00 fica para o estabelecimento." ou os dois; pacote: "A sessão volta para o pacote." |
| Faltou | "Marcar que Ana faltou?" / "Marcar falta" | `wait`, mesmas frases de dinheiro; pacote sem devolução: "A sessão do pacote conta como usada."; sempre "Nenhuma mensagem é enviada." |
| Confirmar | "Confirmar este horário?" / "Confirmar horário" | `ok` "O horário fica como confirmado. Nenhuma mensagem é enviada agora."; linha extra "Falta receber" quando > 0 |

- [ ] **Step 1: Testes que falham.** `texto`: uma asserção por célula acima, com o texto exato. Cartão, com `conferirHorario` simulado:
```ts
it("Cancelar, Faltou e Confirmar não chamam updateStatus no primeiro toque", …)
it("Voltar não grava e devolve o foco ao botão que abriu", …)
it("confirmar cancelar com a caixa: updateStatus('a1','cancelled',true,selo)", …)
it("sem telefone, horário passado ou aviso desligado: sem caixa", …)
it("CHANGED: continua aberta, mostra o aviso e lê de novo", …)
it("leitura falha: Tentar de novo; nada gravado", …)
it("Concluir, Desfazer e Reabrir não abrem conferência", …)
```
- [ ] **Step 2:** `pnpm vitest run tests/unit/conferencia-texto.test.ts tests/unit/atendimento-vidro.test.tsx`: FAIL.
- [ ] **Step 3: Implementar.** Um estado `conferindo: "confirmed" | "cancelled" | "no_show" | null` no lugar de `asking`; uma `Conferencia` (`nested={inSheet}`) no lugar de `pergunta`, da `Folhinha` e do bloco solto. Só o botão de `action === "confirm"` passa a conferir. Fechar a conferência antes de `onSettled`, para o Desfazer receber o toque.
- [ ] **Step 4:** testes acima: PASS. Ajustar os e2e listados e rodá-los. Commit `feat(conferencia): cancelar, faltou e confirmar`.

### Task 4: Remarcar pela ficha e pelo pedido

**Files:** Modify `texto.ts`, `EditAppointmentSheet.tsx`, `RescheduleOptions.tsx`, `RescheduleGlass.tsx`; `tests/unit/{reschedule-options-ui,reschedule-glass}.test.tsx`; `tests/e2e/{pausa,reserva}.spec.ts`. Create `tests/unit/conferencia-remarcar.test.tsx`.

**Interfaces, Produces:**
```ts
export type Mudanca = { cliente: string; servico: string; servicoAntes?: string; preco?: string;
  de: { date: string; time: string; professional?: string }; para: { date: string; time: string; professional?: string };
  pausa?: string; foraDoExpediente?: boolean; podeAvisar: boolean };
export function conferenciaDaMudanca(m: Mudanca): { titulo: string; linhas: Linha[]; efeitos: Efeito[]; caixa?: string };
```
Título "Remarcar para este horário?", botão "Remarcar". Efeito: com caixa, "Ana ainda não sabe da mudança. Marque abaixo se quiser avisar agora."; sem telefone, "Ana não tem WhatsApp. Avise por onde vocês conversam."; pausa, `wait` "Pega sua pausa, das 12:00 às 13:00."; fora do expediente, `wait` "Fica fora do expediente."

- [ ] **Step 1: Testes que falham:** mudou dia ou hora abre a conferência com antes e depois, com e sem telefone; só o serviço mudou salva direto (com pausa, `PauseConfirm` continua); serviço e horário juntos mostram "Serviço" com o antigo riscado e **sem** "Valor", porque o preço novo é calculado ao salvar; pausa vira linha e não pergunta; `SLOT_RESERVED` abre `ReservedAsk` depois; "Aceitar" e "Remarcar direto" usam a mesma tela; `seenStart` vai na chamada; `CHANGED` fecha, avisa e recarrega.
- [ ] **Step 2:** rodar os três arquivos de unidade: FAIL.
- [ ] **Step 3: Implementar.** Na ficha, a `Conferencia` fica fora do `<form>`, ao lado do `ReservedAsk`. `RescheduleConfirm` sai.
- [ ] **Step 4:** PASS, mais e2e `pausa` e `reserva`. Commit `feat(conferencia): remarcar mostra antes e depois`.

### Task 5: Arrastar no calendário

**Files:** Modify `AgendaDay.tsx`, `tests/unit/agenda-day-team.test.tsx`, `tests/e2e/{agenda-dia,calendario-colunas,reserva}.spec.ts`.

**Consumes:** `conferenciaDaMudanca`, `rescheduleAppointment(…, seenStart)`.

- [ ] **Step 1: Testes que falham:** soltar em outro horário abre a conferência, com ou sem telefone, e nada é salvo; soltar na coluna de outra mostra "Profissional" com antes e depois, numa pergunta só; Voltar devolve o bloco; só mudar a duração salva direto; Desfazer sem aviso não abre; Desfazer depois de avisar abre; arrastar outro bloco com a tela aberta devolve o primeiro.
- [ ] **Step 2:** `pnpm vitest run tests/unit/agenda-day-team.test.tsx`: FAIL.
- [ ] **Step 3: Implementar.** `ask` e `passAsk` viram um estado só. `commit` abre quando o começo ou o profissional muda. A caixa segue `clientPhone` e `isFuture`.
- [ ] **Step 4:** PASS, mais os e2e. Commit `feat(conferencia): arrastar confere antes de salvar`.

### Task 6: Agendar, opção A

**Files:** Modify `BookingSteps.tsx`, `AgendarGlass.tsx`, `NewAppointmentSheet.tsx`; `tests/unit/{agendar-vidro,booking-package-sale,booking-package-scope}.test.tsx`; e2e que tocam em "Agendar" como último passo. Create `tests/unit/agendar-conferencia.test.tsx`.

- [ ] **Step 1: Testes que falham:**
```ts
it("último passo: botão 'Confirmar agendamento'; nos outros passos, 'Continuar'", …)
it("com prévia: bloco 'Ana recebe agora no WhatsApp' e 'Ver mensagem'", …)
it("sinal com link agendado: o bloco diz o dia e a hora do link", …)
it("evento de fora: 'Avisar Ana agora' desmarcada no bloco, sem segunda pergunta; notifyClient='0'", …)
it("mensagem desligada em Ajustes: 'Nenhuma mensagem é enviada agora.'", …)
it("pausa: linha de aviso, sem PauseConfirm; um toque agenda", …)
it("toque em até 500 ms depois de chegar no último passo não agenda", …)  // Review Focus 4
```
- [ ] **Step 2:** `pnpm vitest run tests/unit/agendar-conferencia.test.tsx`: FAIL.
- [ ] **Step 3: Implementar.** O bloco substitui o link "Ver o que Ana recebe". `askPause`, `askNotify` e `NotifyAsk` saem de `BookingSteps`. `useArmado(step === REVIEW)` vale no `onSubmit`, que cobre botão, Enter e `AgendarGlass`. O rótulo muda nos dois botões finais; o "Agendar" que abre a folha não muda.
- [ ] **Step 4:** `pnpm test`, e2e de agendar: PASS. Commit `feat(conferencia): agendar deixa a mensagem à vista`.
- [ ] **Step 5: Fechar a parte 1.** Conferir em 320, 375, 768 e 1280 px, com e sem a chave. Atualizar `docs/modulos/agenda/{agendar,cartao-e-status}.md` e `liquid-glass.md` (regra: ação importante usa `ui/Conferencia`; sim ou não simples segue com `ui/Pergunta`). `pnpm typecheck && pnpm lint && pnpm test`, `graphify update .`, PR rascunho com capturas.

---

# Parte 2: Em lote e dinheiro (PR 2)

### Task 7: Concluir todos

**Files:** Modify `CloseAllButton.tsx`, `conferencia/{server,actions,texto}.ts`, `updateStatuses` em `appointments/actions.ts`, `tests/db/conferencia.test.ts`, `tests/e2e/pendencias.spec.ts`. Create `tests/unit/concluir-todos.test.tsx`.

**Interfaces, Produces:**
```ts
export type ItemLote = { id: string; clientName: string; service: string; startsAt: string; priceCents: number; faltaCents: number };
export async function conferirConclusao(ids: string[]): Promise<ActionResult<{ itens: ItemLote[]; totalCents: number; faltaCents: number; selo: string }>>;
updateStatuses(items, selo?: string)
```
`faltaCents` = preço − `appointmentPaidCents`, a mesma conta de `setStatus`. Título "Concluir 3 atendimentos?"; linha "Total"; efeito `wait` "R$ 190,00 entram como recebidos agora. Se alguém não veio ou não pagou, volte e ajuste antes."; com falta zero, "Nada a receber."

- [ ] **Step 1: Testes que falham:** banco: `faltaCents` igual ao lançado depois; sinal pago desconta; um item alterado por outro aparelho devolve `CHANGED` e nenhum muda. Tela: um toque não grava; Voltar não grava; 50 itens; Desfazer não confere.
- [ ] **Step 2:** rodar os dois arquivos: FAIL. **Step 3:** implementar. **Step 4:** PASS e e2e `pendencias`. Commit `feat(conferencia): concluir todos mostra a lista`.

### Task 8: Recusar pedido do link

**Files:** Modify `NotificationsSheet.tsx`, `public-booking/actions.ts`, `tests/db/{public-awaiting-owner,appointment-events-authors,client-push-team}.test.ts`, `tests/unit/{main-actions-roles,public-booking-actions-access}.test.ts`, `tests/e2e/agendamento-online.spec.ts`.

**Interfaces, Produces:** `refusePublicBookingAction(id: string, notifyClient = false, selo?: string)`. O aviso sai só com `notifyClient` **e** a chave de Ajustes ligada.

Título "Recusar este pedido?", botão "Recusar pedido" (danger), efeito `fail` "O pedido é cancelado e o horário volta a ficar livre no link." mais as frases de dinheiro da Task 3.

- [ ] **Step 1: Testes que falham:** sem marcar, `cancel_notice_at` fica vazio; marcado, é preenchido; marcado com Ajustes desligado, vazio; pedido já aprovado em outro aparelho mostra "Esse pedido já foi respondido." sem botão final.
- [ ] **Step 2:** FAIL. **Step 3:** usar `conferirHorario(id, "cancelled")` e `awaitingOwner`; fechar o `<dialog>` do sino antes de abrir, como o Aprovar faz. **Step 4:** PASS e e2e. Commit `feat(conferencia): recusar pergunta antes`.

### Task 9: Encerrar horário fixo

**Files:** Modify `fixed-slots/core.ts` (`endFixedSlot` devolve também `wallet: { toCredit: number; retained: number; sessions: number }`), `fixed-slots/actions.ts`, `FixedSheets.tsx`, `tests/db/fixed-slots-actions.test.ts`, `tests/unit/{fixed-slots-ui,fixed-slots-card}.test.tsx`.

**Interfaces, Produces:** `conferirFixo(slotId: string): Promise<ActionResult<{ clientName: string; regra: string; itens: ItemLote[]; wallet; selo: string }>>` em `conferencia/actions.ts`; `endFixedSlotAction({ id, cancelFuture, selo? })`, com o selo conferido só quando `cancelFuture`.

Caixa "Cancelar também os 4 já marcados", **desmarcada**. Efeito desmarcada: `info` "Os 4 horários já marcados continuam. O cliente não recebe aviso."; marcada: `fail` "Os 4 horários são cancelados. O cliente não recebe aviso." mais o dinheiro.

- [ ] **Step 1: Testes que falham:** padrão não cancela nada; marcada cancela os listados; o total do resumo é igual ao gravado; horário novo criado com a tela aberta devolve `CHANGED`; sem horários, sem caixa.
- [ ] **Step 2:** FAIL. **Step 3:** `EndFixedSheet` passa a ser uma `Conferencia`. **Step 4:** PASS. Commit `feat(conferencia): encerrar horário fixo mostra a lista`.

### Task 10: Cancelar venda de pacote e devolver crédito

**Files:** Modify `wallet/ui/PackagePayBadge.tsx` (props novas `clientName: string; packageName: string`), `ClientWallet.tsx`, `SoldPackages.tsx`, `tests/unit/package-pay-badge.test.tsx`. Create `tests/unit/devolver-credito.test.tsx`.

- [ ] **Step 1: Testes que falham:** venda: linhas Cliente, Pacote, Sessões, Valor, com o texto atual do link agendado ou já enviado como efeito; botão "Cancelar venda". Devolver: valor inválido ou acima do crédito mostra o erro no campo e não abre; válido mostra Valor, Forma, "Crédito hoje" e "Sobra"; efeito "O valor sai do crédito e do caixa do mês. Devolva o dinheiro para Ana por fora da Bubbly."; botão "Devolver R$ 30,00"; a ação só é chamada no fim.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS. Commit `feat(conferencia): venda de pacote e crédito`.

### Task 11: Correção: desativar profissional perde o sinal

**Files:** Modify `team/core.ts`, `team/actions.ts`. Test `tests/db/team-sheet-actions.test.ts`.

**Interfaces, Produces:** `deactivateProfessional(tx, id, plan, now, createdBy?: string | null): Promise<ActionResult<{ touched: string[]; wallet: { toCredit: number; retained: number; sessions: number } }>>`.

- [ ] **Step 1: Teste que reproduz:** profissional com horário futuro de 9000 e 3000 pagos; desativar com `{ kind: "cancel" }`; esperado um `credit_in` de 3000 e `cancel_notice_at` vazio. Outro com sessão de pacote: sessão devolvida.
- [ ] **Step 2:** rodar: FAIL. Se passar, o defeito não existe: registrar isso no PR e manter só o teste.
- [ ] **Step 3:** trocar o `update` em massa por `setStatus(tx, id, "cancelled", now, createdBy, false)` para cada um; erro desfaz tudo. **Step 4:** PASS. Commit separado `fix(equipe): sinal vira crédito ao desativar profissional`.

Horários cancelados assim no passado não são corrigidos aqui. Levantar quantos existem em produção exige OK do Fernando.

### Task 12: Desativar profissional

**Files:** Modify `ProfessionalSheet.tsx`, `team/actions.ts` (`removeProfessional(id, plan, selo?)`), `conferencia/{server,actions,texto}.ts`, `tests/db/conferencia.test.ts`, `tests/e2e/equipe.spec.ts`.

**Interfaces, Produces:** `conferirDesativacao(id: string, plan: DeactivatePlan): Promise<ActionResult<{ name: string; itens: ItemLote[]; wallet; selo: string }>>`, por `ensaio` de `deactivateProfessional`. Só quem tem `team.manage`.

Sem horários: "Desativar Marina?", efeito "Sai da agenda e perde o acesso. O histórico continua." Passar: lista e "Os 4 horários passam para Bia." Cancelar: lista, `fail` "Os 4 horários são cancelados. Nenhum cliente é avisado." mais o dinheiro.

- [ ] **Step 1: Testes que falham:** sem horários, um toque não desativa; a seção "Passar para / Cancelar" continua e cada botão abre a conferência; passar com choque de horário mostra o erro antes do botão final; horário novo com a tela aberta devolve `CHANGED`; ensaio não desativa ninguém.
- [ ] **Step 2:** FAIL. **Step 3:** implementar. **Step 4:** PASS e e2e `equipe`.
- [ ] **Step 5: Fechar a parte 2.** Fichas `carteira.md`, `equipe.md`, `agendamento-online.md`, guia do suporte onde citar esses fluxos, capturas, `typecheck`, `lint`, `test`, `graphify update .`, PR rascunho.

---

# Parte 3: Perguntas curtas (PR 3)

### Task 13: Despesa, despesa fixa e serviço

**Files:** Modify `finance/EditExpenseSheet.tsx`, `finance/RecurringCard.tsx`, `services/OwnedServices.tsx`. Create `tests/unit/perguntas-curtas.test.tsx`.

| Ação | Título | Efeito | Botão |
|---|---|---|---|
| Apagar despesa | "Apagar Aluguel, R$ 900,00?" | "Não dá para desfazer." | "Apagar" (danger) |
| Encerrar fixa | "Encerrar Aluguel, R$ 900,00 por mês?" | "Para de lançar. As já lançadas continuam no histórico." | "Encerrar" (danger) |
| Passar serviço | "Passar Escova para o estabelecimento?" | "Deixa de ser de Marina e passa a ser do estabelecimento." | "Passar" |

- [ ] **Step 1: Testes que falham:** para cada linha: um toque não chama a ação; Voltar não chama; confirmar chama uma vez; "Tentar de novo" de um erro não pergunta outra vez. Pausar e Retomar continuam com um toque.
- [ ] **Step 2:** FAIL. **Step 3:** `Conferencia` sem linhas. **Step 4:** PASS, fichas `financeiro.md` e `servicos.md`, PR rascunho. Commit `feat(conferencia): perguntas curtas`.

---

## Junto com outras frentes

- **Biometria (`claude/biometria-app`):** `confirmIdentity` passa a ser a primeira linha do `onConfirm` da conferência em cancelar horário, encerrar fixo, cancelar venda, apagar despesa e desativar. Se ela entrar antes, mover as chamadas; se entrar depois, avisar a thread. Recusada, a conferência continua aberta.
- **Últimas ações:** nenhuma mudança; o Desfazer do aviso continua.
- **Siri e link público:** chamam o núcleo sem selo e não mudam.
