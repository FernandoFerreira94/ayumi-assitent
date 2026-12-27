# Bloqueio no primeiro acesso Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans (inline, Sonnet). Steps use checkbox syntax.

**Goal:** tela "Proteger o app" no primeiro acesso do app nativo.
**Architecture:** um passo `lock` a mais em `steps.ts` (puro) e uma tela em `EntryFlow.tsx` que usa `lockPlugin()` de `features/native/lock.ts`. Sem servidor, sem migration, sem código nativo.
**Tech Stack:** Next.js, Capacitor, Vitest.
**Spec:** `docs/superpowers/specs/2026-12-27-bloqueio-primeiro-acesso-design.md`

## Global Constraints
- Textos: "Proteger o app", "Ativar Face ID" | "Ativar Touch ID" | "Ativar digital" | "Ativar bloqueio", "Agora não", resumo "Bloqueio" com "Ligado" | "Pulado".
- A barra continua "N de 9": `lock` conta no trecho de `location`.

## Review Focus
- Confirmação recusada (`ok: false`): fica na tela, nada ligado.
- `setOptions` ou `status` lançam erro: a entrada não trava.
- Bloqueio ligado só em uma opção: a tela não aparece e não sobrescreve a escolha.

### Task 1: ordem, pulo e resumo
**Files:** `src/features/onboarding/steps.ts`; teste `tests/unit/onboarding-steps.test.ts`.
**Produces:** `EntryStep` com `"lock"` entre `"location"` e `"intro"`; `LockFact = "checking" | "ask" | "none"`; `EntryFacts.lock?: LockFact` (vazio = `"none"`); `EntryResults.lock: "on" | "skipped"`; `SummaryRow.key` com `"lock"`.
- [ ] Testes: `nextStep("location", {...f, lock: "ask"}) === "lock"`; com `"none"` ou vazio, `"intro"`; `canSkip("lock")`; `dotStates("lock")` igual a `dotStates("location")`; `summaryRows` traz a linha `lock` ("Ligado" com `results.lock === "on"`, "Pulado" com `facts.lock === "ask"`) e não traz com `lock: "none"` e `results.lock: "skipped"`.
- [ ] Ver falhar, implementar, ver passar, commit `feat(entrada): passo do bloqueio`.

### Task 2: tela e ligação
**Files:** `src/features/onboarding/EntryFlow.tsx` (`useLockFact`, `LockScreen`, ícone da linha no resumo); teste `tests/unit/entry-lock.test.tsx`; ficha `docs/modulos/perfil-ajustes.md`.
**Consumes:** `lockPlugin(): LockPlugin | null`, `notifyConfirmFailed()`.
**Produces:** `LockScreen({ onBack, onDone: (r: "on" | "skipped") => void })` exportada para o teste.
- `useLockFact`: sem plugin `"none"`; `status()` com `available` e sem `open` e sem `actions` → `"ask"`; o resto, e erro, `"none"`.
- `LockScreen`: `setOptions({ open: true, actions: true })`; `ok` → `onDone("on")`; `ok: false` fica; erro → `notifyConfirmFailed()`.
- [ ] Testes: botão "Ativar Face ID" chama `setOptions({open:true,actions:true})` e `onDone("on")`; `ok:false` não chama `onDone`; rejeição chama `notifyConfirmFailed`; "Agora não" chama `onDone("skipped")`.
- [ ] Ver falhar, implementar, ver passar; `pnpm typecheck`; suíte de onboarding; `graphify update .`; commit `feat(entrada): ativar o bloqueio no primeiro acesso`; PR.

### Task 3: estado do bloqueio compartilhado e pendência
**Files:** criar `src/features/native/use-lock-status.ts`; `src/features/native/lock.ts`; `src/features/native/LockCard.tsx`; `src/components/nav/connections.ts`; teste `tests/unit/lock-pending.test.tsx`.
**Produces:** `useLockStatus(): LockStatus | null` (null sem plugin, até ler ou em erro; relê em `visibilitychange` e no evento `LOCK_CHANGED`); `emitLockChanged()` chamado por quem muda as opções; `ConnectionKey` com `"bloqueio"`; `ConnectionInput.lock?: boolean | null` (vazio/`null` = item não existe; `false` = desligado); href `"/ajustes"`, rótulo "Bloqueio", ícone `lock`.
- [ ] Testes: `connectionItems` sem `lock` tem 4 itens; com `lock: false` tem 5 e `connectionsDown` conta; `true` não conta; celular sem senha (`available: false`) não vira pendência; `LockCard` desligado mostra o selo "Ativar" e ligado não.
- [ ] Ver falhar, implementar, ver passar, commit `feat(bloqueio): pendência no menu e em Ajustes`.

### Task 4: janela para contas que já existem
**Files:** criar `src/features/native/LockInvite.tsx`; `src/app/(app)/layout.tsx` (junto do `TourGate`, só com o tour concluído); teste `tests/unit/lock-invite.test.tsx`; fichas `docs/modulos/perfil-ajustes.md` e `apps-loja.md`.
**Consumes:** `useLockStatus`, `lockPlugin`, `emitLockChanged`, `notifyConfirmFailed`.
**Produces:** `LockInvite()`; chave `localStorage` `bubbly:lock-invite` gravada ao ativar ou em "Agora não".
- [ ] Testes: abre com status desligado e disponível; não abre sem plugin, com uma opção ligada, sem senha ou com a chave gravada; "Ativar Face ID" liga as duas e fecha; `ok:false` mantém aberta; "Agora não" grava a chave e fecha.
- [ ] Ver falhar, implementar, ver passar; `pnpm typecheck`; `pnpm lint`; suíte; `graphify update .`; commit `feat(bloqueio): convite para quem já usa o app`.
