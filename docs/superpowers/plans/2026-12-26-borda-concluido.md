# Borda verde nos atendimentos concluídos — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Na lista do dia da equipe (Painel no celular, "Todos"), o atendimento concluído ganha borda verde fina e ✓ verde antes do serviço.

**Architecture:** Só apresentação em `TeamDayList.tsx`, decidida por `status === "done"`. A borda usa `border-ok!` porque `.glass` define a borda fora de `@layer`.

**Tech Stack:** React 19, Tailwind 4, Vitest.

**Spec:** pedido do Fernando em 26/12 ("opção 1": borda verde fina + ✓ verde antes do nome do serviço). Abordagens consideradas: (1) borda + ✓, escolhida; (2) só borda, sinaliza apenas por cor; (3) fundo verde claro, pesa mais na tela.

## Global Constraints
- Cor só por token (`--ok`); ícone só de `components/ui/Icon.tsx`.
- Sem mudança de banco, texto ou fluxo.

## Review Focus
- Bloqueio e evento externo na lista não ganham borda nem ✓.
- Falta, cancelado e confirmado não ganham borda nem ✓.
- Serviço longo continua cortando com reticências, com o ✓ visível.

---

### Task 1: Sinal de concluído

**Files:** Modify `src/features/appointments/TeamDayList.tsx`, `docs/modulos/agenda.md` (ou o arquivo de assunto do painel); Test `tests/unit/team-day-list.test.tsx`.

- [ ] Teste "concluído ganha borda verde e ✓; os outros e o bloqueio não": linha `done` tem classe `border-ok!`, um `svg.text-ok` e `aria-label` terminando em "concluído"; as demais não têm.
- [ ] Rodar `pnpm vitest run tests/unit/team-day-list.test.tsx` e ver falhar.
- [ ] Implementar; rodar e ver passar.
- [ ] Atualizar a ficha, `pnpm typecheck && pnpm lint && pnpm test`, commit.
