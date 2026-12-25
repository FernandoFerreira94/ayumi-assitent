# Liquid Glass em clientes: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** menu "Mais", segurar para excluir e pílulas em vidro.
**Architecture:** peças atrás de `useGlass()`; kit baixado por `React.lazy`.
**Tech Stack:** Next 16, React 19, Vitest, Playwright.
**Spec:** docs/superpowers/specs/2026-12-25-liquid-glass-clientes-design.md

## Global Constraints
Sem a chave, HTML igual ao de hoje. `src/components/liquid-glass/` é cópia exata do `webcode-design` `a9436d8`. Toque de 44 px. E2E de vidro usa `umPorVez`.

## Review Focus
1. Escolher no menu dentro da gaveta abre a folha certa, sem fechar a ficha antes da hora.
2. Soltar o botão de excluir antes do fim não exclui.
3. Erro ao excluir: a pergunta continua aberta e dá para tentar de novo.
4. Arrastar o dedo para fora do botão enquanto segura não fecha a folha.
5. Nome longo de serviço na pílula não cria rolagem lateral.

### Task 1: Pílulas
**Files:** `src/components/ui/ChipVidro.tsx` (novo), `WaitlistSheet.tsx`, `PendenciasBoard.tsx`. Test: `tests/unit/chips-vidro.test.tsx`
**Produces:** `ChipVidro({ on: boolean; onClick: () => void; children: ReactNode; motor?: boolean; className?: string })`.
- [ ] Testes: marcada tem `aria-pressed` e visto; "Qualquer dia" desmarca os dias; sem a chave, sem host.
- [ ] Implementar.

### Task 2: Mais e Excluir
**Files:** `src/features/clients/ClientGlass.tsx` (novo: `ClientMenu`, `HoldDelete`), `ClientRow.tsx`, `HistorySheet.tsx` (controlada por fora), `glass-hold-button.tsx` (cópia). Test: `tests/unit/clientes-vidro.test.tsx`
**Produces:** `ClientMenu({ onHistory, onEdit, onDelete })`; `HoldDelete({ busy: boolean; onConfirm: () => void })`.
- [ ] Testes: com a chave não há botões soltos de Histórico, Editar e Excluir; segurar não é pulado por um toque; dois toques excluem; sem a chave, como hoje.
- [ ] Implementar.

### Task 3: Conferir
- [ ] `tests/e2e/vidro-clientes.spec.ts`, fotos, `tsc`, lint, suíte, e2e de clientes, espera e pendências; fichas `clientes.md` e `marca-ui.md`.
