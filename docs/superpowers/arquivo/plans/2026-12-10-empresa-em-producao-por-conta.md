# Empresa em produção por conta liberada — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** levar `claude/empresa` para a `main` com o Empresa travado: só conta com `tenants.billing_test = true` vira Empresa até 01/01/2027 00:00 BRT.

**Architecture:** atualizar a `claude/empresa` com a `main` em 5 PRs por área (worktree `ayumi-empresa-merge`, branch `claude/empresa-merge-main`, um PR por etapa contra `claude/empresa`); depois uma função única `empresaLiberado` ligada no ponto onde o salão ganha profissional (`assertSeatAvailable` / `upgradePlanIfTeam` em `src/features/team/core.ts`) e no menu; por fim PR `claude/empresa` → `main`.

**Tech Stack:** Next.js, TypeScript, Drizzle, Postgres, Vitest (`tests/unit`, `tests/db`), Playwright (`tests/e2e`), pnpm.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-10-empresa-em-producao-por-conta-design.md`

## Global Constraints
- Abertura pública: `2027-01-01T03:00:00Z` (01/01/2027 00:00 America/Sao_Paulo).
- Liberação manual: só `tenants.billing_test` (já na main, migration 0135). Nenhuma flag nova, nenhuma variável nova.
- Botão Empresa do site continua "Em breve" (PR 411): não tocar.
- Migrations novas (0073–0077, 0079–0082, 0100, 0120) não rodam em produção sem OK do Fernando; nenhum comando de migration contra o `.env.local` (produção). Teste em banco local `bubbly-local-db:5451` ou `_test` próprio.
- Conflito: em arquivo só da main, vence a main; em arquivo que o Empresa mudou, manter as duas intenções. 0093: fica a versão da main.
- Merge de PR só com CI verde; só avisa o Fernando.
- Ao fim: `graphify update .` e ficha em `docs/modulos/` (team) atualizada.

## Review Focus
- Conta Individual sem Plano de teste tenta adicionar 2ª profissional → recusada com mensagem clara, nada gravado.
- Conta que já é Empresa e teve o Plano de teste desligado → nada some; só bloqueia nova profissional ativa.
- Virada de 31/12 23:59 BRT para 01/01 00:00 BRT → libera exatamente na virada (fuso, não UTC).
- Dona sozinha (1 profissional = ela mesma) sem liberação → agenda, cobrança e lembretes iguais aos da main hoje.
- Fluxo de convite (`invite-accept.ts`) sem liberação → não cria profissional ativa por fora da trava.

---

### Task 1: Etapa (a) — schema e migrations

**Files:** `src/db/schema.ts`, `src/db/migrations/*`, `drizzle`/meta se houver conflito.

- [ ] Step 1: na worktree, `git merge --no-commit origin/main`. Um merge não se divide em PRs; as 5 etapas são a ordem de resolução e de checagem dentro de um único PR. Resolver primeiro `src/db/**`.
- [ ] Step 2: conferir que `src/db/migrations` tem 0073–0077, 0079–0082, 0100, 0120 da Empresa e todas as da main até 0135, sem nome repetido com conteúdo diferente (exceto 0093 = main).
- [ ] Step 3: aplicar todas no banco local descartável (`$env:DATABASE_URL="postgresql://bubbly:bubbly@127.0.0.1:5451/bubbly_empresa_merge"`) rodando o script de migração pelo Fernando ou pelo guard permitido; esperado: sem erro, rodar 2x sem erro (idempotência).
- [ ] Step 4: seguir para as etapas (b)–(e) sem comitar; o commit de merge sai no fim da (e).

### Tasks 2–5: Etapas (b)–(e) — resolução por área

Mesma mecânica do Task 1, uma área por vez, com `pnpm typecheck` e os testes da área verdes:
- (b) `src/features/payments/**`, `src/features/wallet/**`, `tests/unit/payout.test.ts` → `pnpm vitest run tests/unit tests/db -t "pay|wallet|payout|deposit"`
- (c) `src/features/reminders/**`, `messaging/**`, `bolha/**`, `tests/unit/whatsapp-renew.test.ts` → `-t "remind|message|bolha|whatsapp"`
- (d) `src/features/appointments/**`, `clients/**`, `hours/**` → `-t "agenda|appointment|client|hours|booking"`
- (e) `src/features/salon/**`, `dashboard/**`, `components/nav/**`, `src/app/(app)/**`, restante → suíte inteira: `pnpm typecheck && pnpm lint && pnpm vitest run`
- [ ] Ao fim do (e): push `claude/empresa-merge-main`, PR draft contra `claude/empresa`, CI verde, merge.

### Task 6: Trava `empresaLiberado`

**Files:**
- Create: `src/features/team/empresa-gate.ts`
- Modify: `src/features/team/core.ts` (`assertSeatAvailable`, `upgradePlanIfTeam`), menu que mostra Equipe/Gestão (`src/components/nav/**`) e `src/app/(app)/layout.tsx` (já lê `billing_test`)
- Test: `tests/unit/empresa-gate.test.ts`, `tests/db/empresa-gate.test.ts`

**Interfaces:**
- Produces: `export const EMPRESA_OPEN_AT = new Date("2027-01-01T03:00:00Z")`; `export function empresaLiberado(t: { billingTest: boolean }, now: Date): boolean`.
- `assertSeatAvailable(tx, tenantId)` passa a: contar profissionais ativas; se `>= 1` e `!empresaLiberado` → `fail("O plano Empresa abre em 01/01/2027. Fale com o suporte para testar antes.")`.

- [ ] Step 1: unit test — `empresaLiberado({billingTest:false}, new Date("2027-01-01T02:59:59Z")) === false`; `...("2027-01-01T03:00:00Z") === true`; `empresaLiberado({billingTest:true}, new Date("2026-12-10T12:00:00Z")) === true`.
- [ ] Step 2: rodar, ver falhar; implementar; ver passar.
- [ ] Step 3: db test (`tests/db`, banco `_test` próprio como `tests/db/professionals.test.ts`): tenant sem billing_test com 1 profissional ativa → `createProfessional` e `activateProfessional` devolvem erro e `plan` segue `individual`; com billing_test → cria e vira `empresa`; tenant já `empresa` com billing_test desligado → listagem e dados intactos, nova ativa recusada; aceitar convite sem liberação → recusado.
- [ ] Step 4: implementar em `core.ts` (passar `now` como `new Date()` no chamador de ação; ler `billing_test` do tenant na mesma tx). Esconder no menu o convite/"Adicionar profissional" quando não liberado (passar `empresaLiberado` do layout).
- [ ] Step 5: e2e curto em `tests/e2e` (Fernando roda): conta sem Plano de teste não vê "Adicionar profissional".
- [ ] Step 6: commit "feat(team): Empresa só para conta liberada até 01/01/2027"; atualizar ficha `docs/modulos/` do módulo team; `graphify update .`.

### Task 7: PR `claude/empresa` → `main`

- [ ] Step 1: abrir PR (draft → pronto) com corpo de atribuição; lista das 11 migrations e o aviso de que rodam só com OK.
- [ ] Step 2: CI verde; revisão final (Sonnet) do diff inteiro focando Review Focus.
- [ ] Step 3: merge; avisar o Fernando com o bloco PowerShell pronto das migrations para ele liberar.
- [ ] Step 4: após as migrations, conferir no Railway que o deploy subiu e que uma conta sem Plano de teste segue Individual.
