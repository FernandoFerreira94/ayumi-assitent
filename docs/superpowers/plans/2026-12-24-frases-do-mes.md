# Frases do mês: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A IA gera uma vez por mês as frases dos avisos, o Fernando aprova no Admin e todos os estabelecimentos sorteiam do mesmo banco.

**Architecture:** Uma linha por mês em `platform_notice_months` (jsonb), sem estabelecimento. Um job diário gera o rascunho e avisa o dono; `runOwnerNotices` carrega os meses aprovados uma vez por rodada e passa as frases por `NoticeDeps`. O sorteio e os textos com dados continuam puros em `texts.ts`, com as frases fixas como reserva.

**Tech Stack:** Next.js App Router, TypeScript, SQL via Drizzle, PostgreSQL, pg-boss, zod, Anthropic SDK (`claude-haiku-5-5`), Vitest.

**Spec:** `docs/superpowers/specs/2026-12-24-frases-do-mes-design.md`

## Global Constraints

- Limites, mínimos e quantidades: tabela da spec, em uma constante só (`BANKS`).
- `platform_notice_months` sem GRANT para `app_user`; leitura e escrita só pelo servidor.
- Nenhum dado de estabelecimento vai no prompt.
- Falha de banco ou de IA nunca impede um aviso: cai nas frases fixas.
- Textos visíveis: "Bubbly", "estabelecimento", sem travessão.
- Migration: número = maior da `origin/main` + 1 na hora de criar (hoje 0165), conferindo PRs abertos.
- Testes de banco e e2e só no CI. A prova paga (`pnpm eval:frases`) só com OK do Fernando.
- Ordem no ar: este PR antes de pôr `ANTHROPIC_API_KEY` no worker.

## Review Focus

1. Aviso de 31/12 (Ano Novo): usa a mensagem de janeiro, não a de dezembro. (Task 3)
2. Dona sem nome cadastrado: "Bom dia, {nome}!" vira "Bom dia!", sem vírgula solta. (Task 1)
3. Mês trocado: `variant` gravado no banco antigo não quebra o sorteio no novo, de tamanho diferente. (Task 1)
4. Fernando edita um mês aprovado e apaga frases até ficar abaixo do mínimo: aquele grupo volta às fixas, o resto continua. (Task 1)
5. Dois workers no mesmo minuto: uma geração só, um aviso só. (Task 2)

---

### Task 1: Banco de frases puro, com reserva

**Files:**
- Create: `src/features/owner-notices/phrases.ts`
- Modify: `src/features/owner-notices/plan.ts`, `src/features/owner-notices/texts.ts`, `src/features/owner-notices/core.ts` (só as chamadas)
- Test: `tests/unit/notice-phrases.test.ts`, `tests/unit/owner-notices.test.ts`

**Interfaces:**
- Produces:
  - `type BankKey = "hello.manha" | "hello.noite" | "opener" | "empty" | "dayEnd" | "dayEndLate" | "weekOpener" | "weekTip"`
  - `type MonthPhrases = { banks: Partial<Record<BankKey, string[]>>; greetings: Record<string /* YYYY-MM-DD */, string[]> }`
  - `BANKS: Record<BankKey, { ask: number; min: number }>`
  - `phraseProblem(group: BankKey | "greeting", text: string): string | null` (motivo em pt-BR)
  - `cleanMonth(raw: unknown, dates: string[]): MonthPhrases` (descarta inválidas e repetidas, nunca lança)
  - `bankOf(key: BankKey, m: MonthPhrases | null): readonly string[]` (mês se atingir `min`, senão as fixas)
  - `greetingFor(date: string, holiday: string, salon: string, m: MonthPhrases | null, rand?: () => number): string`
  - `fillHello(text: string, name: string | null): string`
  - `dayEndTitle(nowMin: number, hello: string, name: string | null): string` (em `texts.ts`)
  - `recentLimit(size: number): number` = `Math.max(3, Math.floor(size / 2))`
- `morningText`, `dayEndText` e `weekFallback` passam a receber o texto já escolhido, no lugar do índice.
- As fixas de `hello` são `Bom dia, {nome}!` e `Boa noite, {nome}!`. O `hello` é sorteado sem histórico (`variant` guarda só a frase do corpo).
- `plan.ts`: `dueNotices` com a regra "Só Bom dia e Boa noite" da spec (constantes `MORNING_LATEST = 11 * 60`, `NOON = 12 * 60`, `NIGHT_MIN = 18 * 60`). O título do fim do dia usa `hello.noite` quando a hora do envio é ≥ `NIGHT_MIN`. O botão de teste (`testNotice`) também diz "Bom dia". `greeting()` de `lib/dates` não muda: outras telas usam.

- [ ] **Step 1: Testes que falham**

```ts
expect(phraseProblem("opener", "Hoje tem 5 clientes")).toMatch(/número/);
expect(phraseProblem("opener", "Bom dia — vamos lá")).toMatch(/travessão/);
expect(phraseProblem("opener", "Ganhe R$ hoje")).toMatch(/dinheiro/);
expect(phraseProblem("opener", "Oi, {nome}")).toMatch(/marcador/);
expect(phraseProblem("hello.noite", "Bom dia, {nome}!")).toMatch(/Boa noite/);
expect(phraseProblem("greeting", "Feliz Natal!")).toMatch(/\{salao\}/);
expect(phraseProblem("opener", "a".repeat(111))).toMatch(/110/);
expect(phraseProblem("opener", "Que o dia seja leve.")).toBeNull();

expect(cleanMonth("lixo", [])).toEqual({ banks: {}, greetings: {} });
const m = { banks: { opener: ["Uma."], empty: ["A.", "B.", "C.", "D."] }, greetings: {} };
expect(bankOf("opener", m)).toContain("Que o dia seja leve."); // abaixo do mínimo: fixas
expect(bankOf("empty", m)).toEqual(["A.", "B.", "C.", "D."]);

// `kinds`, `work` e `h` já existem em owner-notices.test.ts; `at(15)` = único atendimento às 15h
expect(kinds({ ...work, appts: at(15), nowMin: h(10, 55) })).not.toContain("morning");
expect(kinds({ ...work, appts: at(15), nowMin: h(11) })).toContain("morning");
expect(kinds({ ...work, appts: at(15), nowMin: h(12) })).not.toContain("morning");
expect(kinds({ ...work, appts: [], hours: { opens: h(14), closes: h(20) }, nowMin: h(11) })).toContain("morning");
expect(dayEndTitle(h(18), "Boa noite, {nome}!", "Yumi")).toBe("Boa noite, Yumi! 🌙");
expect(dayEndTitle(h(14), "Boa noite, {nome}!", "Yumi")).toBe("Fim do expediente ✨");

expect(fillHello("Bom dia, {nome}!", null)).toBe("Bom dia!");
expect(fillHello("Bom dia, {nome}!", "Yumi")).toBe("Bom dia, Yumi!");
expect(pickVariant(4, [11, 9, 7], () => 0)).toBe(0); // índices de um mês maior
expect(greetingFor("2027-01-01", "Ano Novo", "Studio Yumi", null)).toContain("Studio Yumi");
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/notice-phrases.test.ts` → FAIL (módulo não existe)
- [ ] **Step 3:** Implementar `phrases.ts` e trocar as assinaturas em `texts.ts`; atualizar os testes atuais de `owner-notices.test.ts`, mudando só os que esperam "Boa tarde", "Boa noite" na manhã ou o título antigo do fim do dia.
- [ ] **Step 4:** `pnpm vitest run tests/unit/notice-phrases.test.ts tests/unit/owner-notices.test.ts` → PASS
- [ ] **Step 5:** `git commit -m "feat(avisos): banco de frases do mês com reserva fixa"`

---

### Task 2: Tabela, geração e job

**Files:**
- Create: `src/db/migrations/0165_notice_months.sql`, `src/features/owner-notices/months.ts` (banco), `src/features/owner-notices/generate.ts` (IA), `src/features/owner-notices/month-run.ts` (job)
- Modify: `src/worker/index.ts`
- Test: `tests/unit/notice-generate.test.ts`, `tests/db/notice-months.test.ts`

**Interfaces:**
- Consumes: `cleanMonth`, `BANKS`, `MonthPhrases` (Task 1).
- Produces:
  - `type NoticeMonth = { month: string /* YYYY-MM */; status: "generating" | "draft" | "approved" | "failed"; phrases: MonthPhrases; generations: number; approvedAt: Date | null }`
  - `targetMonth(today: string): string` (dia 20 em diante = mês seguinte; antes = mês atual)
  - `greetDates(month: string): { date: string; name: string }[]` (nacionais com `greet`)
  - `claimMonth(month: string): Promise<boolean>`, `saveDraft(month: string, phrases: MonthPhrases, usage: GenUsage): Promise<void>`, `failMonth(month: string): Promise<void>`, `getMonth(month: string): Promise<NoticeMonth | null>`, `approvedPhrases(months: string[]): Promise<Map<string, MonthPhrases>>`
  - `type GenUsage = { inputTokens: number; outputTokens: number; costMicros: number }`
  - `generateMonth(input: { month: string; dates: { date: string; name: string }[] }, client?: Pick<Anthropic, "messages">): Promise<{ phrases: MonthPhrases; usage: GenUsage }>`
  - `runNoticeMonth(deps: { today: string; generate: typeof generateMonth; notify: typeof notifyOwner }): Promise<"generated" | "reminded" | "failed" | "idle">`

Tabela: `month date PRIMARY KEY` (dia 1), `status text CHECK`, `phrases jsonb NOT NULL DEFAULT '{}'`, `generations int NOT NULL DEFAULT 0 CHECK (generations <= 3)`, `claimed_at`, `approved_at`, `approved_by`, `reminded_at`, `input_tokens`, `output_tokens`, `cost_micros`, `prompt_version text`, `created_at`, `updated_at`. RLS ligada e forçada, política só `server_owner`, como `support_ticket_runs` na 0164. Só aditiva; o rollback (remover a tabela) vai no cabeçalho.

- [ ] **Step 1: Testes que falham**

```ts
expect(targetMonth("2026-12-24")).toBe("2027-01");
expect(targetMonth("2027-01-19")).toBe("2027-01");
expect(targetMonth("2027-01-20")).toBe("2027-02");
expect(greetDates("2027-01")).toEqual([{ date: "2027-01-01", name: "Ano Novo" }]);
expect(greetDates("2027-07")).toEqual([]);
```

Em `notice-generate.test.ts`, com cliente falso: pede `output_config.format` json_schema, uma chamada só, prompt só com mês e datas; `stop_reason: "max_tokens"` lança; frase com `R$` é descartada.

Em `notice-months.test.ts` (CI): dois `claimMonth` ao mesmo tempo dão um `true`; `generating` há mais de 15 min pode ser retomado; `failed` pode ser retomado no dia seguinte; a 4ª geração é negada; `app_user` não lê a tabela; `approvedPhrases` ignora `draft`; `runNoticeMonth` com rascunho pronto não gera de novo e lembra uma vez só, a 2 dias do fim do mês.

- [ ] **Step 2:** `pnpm vitest run tests/unit/notice-generate.test.ts` → FAIL
- [ ] **Step 3:** Implementar. Modelo `claude-haiku-5-5`, `max_tokens` 6000, timeout 60 s, 1 nova tentativa, `thinking` desligado. Claim atômico por `INSERT ... ON CONFLICT DO UPDATE ... WHERE ... RETURNING`. Log só com mês, tokens e custo. Fila `notice-month`, `0 13 * * *` (10:00 BRT).
  Avisos ao dono, com `url: "/admin/frases"`: "Frases de janeiro prontas" / "Toque para ler e aprovar."; no lembrete, "Falta aprovar as frases de janeiro" / "Sem aprovação, o mês começa com as frases fixas."
- [ ] **Step 4:** mesmo comando → PASS; testes de banco no CI.
- [ ] **Step 5:** `git commit -m "feat(avisos): gera as frases do mês uma vez para todos"`

---

### Task 3: Avisos usam o mês aprovado

**Files:**
- Modify: `src/features/owner-notices/core.ts`, `src/features/owner-notices/run.ts`
- Remove: `src/features/owner-notices/ai.ts`
- Test: `tests/db/notice-months.test.ts`, `tests/db/avisos-profissional.test.ts`

**Interfaces:**
- Consumes: `bankOf`, `greetingFor`, `fillHello`, `recentLimit` (Task 1); `approvedPhrases` (Task 2).
- Produces: `NoticeDeps.phrases?: (date: string) => MonthPhrases | null`, no lugar de `NoticeDeps.ai`; `NoticeAi` deixa de existir.

- [ ] **Step 1: Testes que falham (CI)**
  - Dois estabelecimentos com o mesmo mês aprovado recebem frases desse mês, cada um com o próprio nome e a própria contagem.
  - Aviso de 31/12 com dezembro e janeiro aprovados: `detail` vem de `greetings["2027-01-01"]` de janeiro, com o nome do estabelecimento.
  - Mês em `draft`, ou leitura do banco falhando: sai a frase fixa e `sent` é 1.
  - Roteiro da semana: abertura e dica do mês, linhas dos dias com os números do código.
- [ ] **Step 2:** Implementar. `run.ts` chama `approvedPhrases([mês de hoje, mês de amanhã])` uma vez, antes do laço, com erro virando mapa vazio. `recentVariants` usa `recentLimit(size)`. Saem `weekPlanAi` e `holidayGreetingAi`.
- [ ] **Step 3:** `pnpm tsc --noEmit`, `pnpm eslint src/features/owner-notices` e os unitários das Tasks 1 e 2, em paralelo → sem erro. `git grep -n "holidayGreetingAi\|weekPlanAi" -- src` → vazio.
- [ ] **Step 4:** `git commit -m "feat(avisos): todos os estabelecimentos sorteiam as frases do mês"`

---

### Task 4: Admin > Frases do mês

**Files:**
- Create: `src/app/admin/frases/page.tsx`, `src/features/owner-notices/month-actions.ts`, `src/features/admin/ui/MonthPhrasesPanel.tsx`
- Modify: `src/features/admin/ui/AdminNav.tsx`, `src/features/admin/audit.ts`
- Test: `tests/db/notice-month-actions.test.ts`

**Interfaces:**
- Consumes: `getMonth`, `claimMonth`, `saveDraft`, `generateMonth`, `phraseProblem`.
- Produces (todas com `requireAdmin` e registro no `admin_audit_log`):
  - `approveMonthAction(input: { month: string }): Promise<ActionResult>`
  - `savePhraseAction(input: { month: string; group: string /* BankKey ou data */; index: number; expected: string; text: string | null }): Promise<ActionResult>` (`null` remove; `expected` diferente do gravado = conflito)
  - `regenerateMonthAction(input: { month: string }): Promise<ActionResult>`
- Ações do registro: `view_month_phrases`, `month_phrases_approved`, `month_phrases_edited`, `month_phrases_regenerated`.

Tela: carregar as skills `webcode-ui-patterns`, `webcode-components` e `webcode-interface-craft`; usar `AdminShell` e os componentes que o painel já usa. Mês no topo com a situação ("Esperando você", "Aprovado", "Gerando", "Falhou"); grupos com nome de gente ("Bom dia", "Dia com clientes", "Agenda livre", "Fim do expediente", "Semana" e cada data pelo nome); prévia com nome e números de exemplo; "Aprovar o mês" fixo embaixo no celular. "Gerar de novo" avisa que troca as frases e quantas gerações restam. Vazio: "As frases de janeiro são geradas a partir do dia 20." Item de menu "Frases do mês", com um ícone existente que o menu ainda não use.

- [ ] **Step 1: Testes que falham (CI):** quem não é admin recebe `NOT_FOUND`; aprovar grava `approved_by`; editar com "R$" devolve o motivo e não grava; editar com `expected` velho devolve conflito; gerar de novo volta a `draft` e a 4ª é negada; se a nova geração falhar, as frases anteriores e a aprovação ficam.
- [ ] **Step 2:** Implementar ações e tela.
- [ ] **Step 3:** `tsc` e `eslint` → sem erro; prints em 390 px e 1280 px, claro e escuro, com rascunho, aprovado e vazio, anexados ao PR.
- [ ] **Step 4:** `git commit -m "feat(admin): revisar e aprovar as frases do mês"`

---

### Task 5: Prova da IA e documentação

**Files:**
- Create: `scripts/eval-frases.ts`
- Modify: `package.json`, `docs/modulos/avisos-push.md`, `docs/modulos/admin.md`

- [ ] **Step 1:** `pnpm eval:frases` gera dezembro (Natal), janeiro (Ano Novo), maio (Dia das Mães) e julho (sem data), em paralelo. Passa se, em cada mês, todos os grupos atingirem o mínimo, no máximo 10% das frases forem descartadas e nenhuma mensagem citar outra data. Imprime as frases, os tokens e o custo; recusa rodar no CI ou sem chave.
- [ ] **Step 2:** Atualizar as duas fichas (tabela, job, tela, "IA uma vez por mês"); `graphify update .`
- [ ] **Step 3:** `git commit -m "docs(avisos): prova e ficha das frases do mês"`
- [ ] **Step 4:** Pedir ao Fernando o OK da prova paga e, com ela aprovada, o OK para juntar e para pôr a chave no worker.
