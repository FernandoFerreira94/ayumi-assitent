# Teste grátis de 7 dias · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O teste grátis do assinante passa de 14 para 7 dias em todo o produto (código, banco, site, termos, Bolha, avisos, testes e docs).

**Architecture:** A regra mora em `src/features/billing/trial.ts` (`TRIAL_DAYS`, `LAUNCH_TRIAL_END`) e no default de `tenants.trial_ends_at`. Uma migration nova (0150) troca o default e recalcula quem ainda não começou o teste. Textos seguem a regra.

**Tech Stack:** Next.js, Drizzle/Postgres, Vitest, Playwright.

**Spec:** decisão do Fernando (17/12/2026): "alterar o período de teste de 14 dias para 7 dias, sem objeção". Base anterior: `docs/superpowers/arquivo/specs/2026-12-10-teste-gratis-14-dias-design.md`.

## Global Constraints

- `TRIAL_DAYS = 7`. `TRIAL_WARN_DAYS = 3` (sem mudança).
- Corte de lançamento: grátis até 31/12/2026, depois 7 dias → `LAUNCH_TRIAL_END = 2027-01-08T02:59:59.999Z` (07/01/2027 23:59:59.999 em São Paulo).
- Conta: `trial_ends_at = max(created_at + 7 dias, corte)`.
- **Fora do escopo:** a cortesia de 14 dias da tela de cancelar e do admin (`courtesy.ts`, `CancelFlow`, `StayedCard`, `CourtesySheet`) é outra regra e continua 14.
- Fora do escopo: janelas de 14 dias de agenda online, calendário, Meta, folha quinzenal, backups (privacidade).
- Migrations antigas (0145) não são editadas; a mudança vai em migration nova.

## Review Focus

1. Conta criada antes do corte: deve acabar o teste em 07/01/2027, não em 14/01 (migration recalcula todos com `trial_ends_at` ainda no futuro e sem assinatura começada).
2. Conta com teste já estendido pelo admin (`billing_test`/cortesia) não pode perder dias: a migration só toca `trial_ends_at = greatest(created_at + 14 days, corte antigo)` exato.
3. Aviso de 3 dias e do último dia continuam corretos com 7 dias (testes de `trialInfo`).
4. Site: o teste `site-planos` não pode aceitar "14 dias de teste" de volta.
5. Bolha responde "7 dias" no menu e no conhecimento.

---

### Task 1: Regra e banco

**Files:** Modify `src/features/billing/trial.ts`, `src/db/schema.ts`; Create `src/db/migrations/0150_trial_7_dias.sql`; Test `tests/unit/billing-trial.test.ts`, `tests/db/billing-schema.test.ts`, demais testes que fixam `2027-01-15T02:59:59.999Z` como fim de teste.

- [ ] Testes: `TRIAL_DAYS` = 7; `LAUNCH_TRIAL_END` = `2027-01-08T02:59:59.999Z`; cadastro após o corte ganha 7 dias; `trialInfo` com datas ao redor de 07/01; default do banco = `2027-01-08T02:59:59.999Z`.
- [ ] Rodar e ver falhar.
- [ ] Trocar constantes, comentário e default do schema; migration 0150: novo default e `UPDATE tenants SET trial_ends_at = greatest(created_at + interval '7 days', corte novo) WHERE trial_ends_at = greatest(created_at + interval '14 days', corte antigo)`.
- [ ] Rodar unit + db de billing; commit.

### Task 2: Textos (app, Bolha, avisos, site, termos)

**Files:** `src/features/launch/launch.ts`, `src/features/bolha/knowledge.ts`, `src/features/bolha/menu.ts`, `site/public/index.html`, `site/public/barbearia.html`, `site/public/termos.html`, testes `launch`, `billing-plan-ui` (datas do teste), `billing-trial-notice`, `site-planos`.

- [ ] Testes: aviso contém "7 dias de teste grátis"; datas "07/01" / "07/01/2027"; `site-planos` recusa `/14 dias de teste/`.
- [ ] Trocar textos; rodar; commit.

### Task 3: Docs

- [ ] `docs/decisoes/README.md`, `docs/modulos/assinatura.md`, `bolha.md`, `suporte.md`: 7 dias e corte 07/01. Commit.
- [ ] `tsc`, lint, vitest completo.
