# Liquid Glass no atendimento: plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** ações, pergunta de Cancelar, quantidades, serviço e topo do Calendário em vidro.
**Architecture:** peças em `src/components/ui/` atrás de `useGlass()`; CSS no fim de `globals.css`.
**Tech Stack:** Next 16, React 19, Tailwind 4, Vitest, Playwright.
**Spec:** docs/superpowers/specs/2026-12-25-liquid-glass-atendimento-design.md

## Global Constraints
Sem a chave, HTML igual ao de hoje. `src/components/liquid-glass/` não se edita. Toque de 44 px. Textos pt-BR.

## Review Focus
1. Esc na folhinha de Cancelar fecha só ela, não a gaveta.
2. Folhinha no primeiro cartão da lista não fica cortada.
3. Enter na busca de serviço escolhe a opção e não envia o formulário.
4. Busca "unha" acha "Unha", "cafe" acha "Café"; nada encontrado mostra aviso.
5. "Hoje" com o mês atual aberto não quebra nem troca de tela.

### Task 1: Quantidade
**Files:** `src/components/ui/Quantidade.tsx` (novo), `DurationStepper.tsx`, `EditDetailsSheet.tsx`, `ServiceForm.tsx`, `UsedProductsSection.tsx`. Test: `tests/unit/quantidade-vidro.test.tsx`
**Produces:** `Quantidade({ texto, children, menos, mais, className?, motor? })`, com `menos`/`mais` = `{ label: string; disabled: boolean; onClick: () => void }`; `Duracao({ minutes })`.
- [ ] Teste: com a chave, um `data-glass-host` com os dois botões e o texto "1h30"; limites desabilitam. Sem a chave, sem host.
- [ ] Implementar.

### Task 2: Ações e Cancelar
**Files:** `src/components/ui/Folhinha.tsx` (novo), `AppointmentCard.tsx`. Test: `tests/unit/atendimento-vidro.test.tsx`
**Produces:** `Folhinha({ onClose, children, className? })`: absoluta dentro de um pai `relative`, acima do botão.
- [ ] Testes: grupo com 5 ações na ordem, sem "Se não acontecer"; Cancelar abre a pergunta com foco em "Voltar"; Esc fecha, não chega ao `document` e devolve o foco; confirmar chama `updateStatus` com o aviso marcado; sem a chave, título e botões de hoje.
- [ ] Implementar.

### Task 3: Lista com busca
**Files:** `src/components/ui/SelectBusca.tsx` (novo), `EditAppointmentSheet.tsx`. Test: `tests/unit/select-busca.test.tsx`
**Produces:** `SelectBusca({ name, label, options: { id: string; label: string; hint?: string }[], defaultId, onChange })`, com `<input type="hidden" name>`.
- [ ] Testes: abre, filtra "gel" e "cafe", escolhe por toque e por seta + Enter, vai no FormData, Esc fecha.
- [ ] Implementar.

### Task 4: Calendário
**Files:** `CalendarBar.tsx`, `CalendarShell.tsx`, `calendario/page.tsx`. Test: `tests/unit/calendario-vidro.test.tsx`
- [ ] Testes: com a chave "Hoje" fica entre as setas e `TodayFab` não aparece; sem a chave, o contrário.
- [ ] Implementar.

### Task 5: Conferir
- [ ] `tests/e2e/vidro-atendimento.spec.ts`; fotos comparadas com as pranchas; `tsc`, lint, suíte unitária, e2e afetados; fichas `agenda/cartao-e-status.md` e `marca-ui.md`.
