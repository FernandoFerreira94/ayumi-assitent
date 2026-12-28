# Resumo antes de Desfazer e Refazer: plano

**Goal:** confirmar Desfazer/Refazer vendo o efeito. **Spec:** `../specs/2026-12-28-resumo-desfazer-design.md`. Sem migration, sem dependência nova.

**Review Focus:** resumo gravando algo (teste de banco); horário mudando entre resumo e toque (`CHANGED`); conta só para consulta; cliente que pediu SAIR (sem caixa); Drawer por cima do sino.

1. `features/recent-actions/preview.ts`: `previewUndo(tx, me, id)` (ensaio) e `undoSeen(tx, me, id, notify, selo?)`; `Undone.wallet`. Ações `previewRecent` e `undoRecent(id, notify, selo?)`. Teste: `tests/db/recent-preview.test.ts`.
2. `features/recent-actions/conferencia-texto.ts`: `conferenciaDoDesfazer(resumo)`. Teste: `tests/unit/recent-actions-texto.test.ts`.
3. `RecentRow`/`RecentList`/`RecentActionsHost`/`RecentTab`: trocar `NotifyAsk` por `Conferencia`; sino abre a folha com o resumo. Testes de tela e e2e.
4. Ficha `docs/modulos/ultimas-acoes.md`.
