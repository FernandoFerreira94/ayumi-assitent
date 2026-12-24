# Task 5: Guia, fichas e conferência final

**Files:** Modify `src/features/suporte-ia/guia/agenda.ts` (`bloquear-horario`), `docs/modulos/agenda.md`, `docs/modulos/agenda/por-profissional.md`, `docs/modulos/calendario-iphone.md`, `docs/superpowers/README.md`

- [ ] **Step 1: Guia do suporte.** Título "Bloquear um horário, o dia todo ou vários dias". Os passos citam "Horário", "Dia todo" e "Vários dias". Em "Não deixa bloquear": em Horário, remarcar ou cancelar antes; em dias inteiros, "Bloquear e resolver depois". Dúvida nova "Vou voltar antes": remover o período e bloquear de novo com a data certa.
- [ ] **Step 2: Fichas.** `agenda.md`: um registro por período, `blocks/days.ts`, `held` em `overlapsBlock`, `force` só em dias inteiros. `por-profissional.md`: Desfazer devolve à mesma pessoa. `calendario-iphone.md`: entra o bloqueio que cruza a janela. `docs/superpowers/README.md`: linha deste plano.
- [ ] **Step 3:** `pnpm typecheck && pnpm lint && pnpm test` → tudo verde, com `DATABASE_URL` local `_test`.
- [ ] **Step 4: Conferir na tela** em 375 × 667, 390 × 844 e 1280: três modos, aviso de clientes, faixa com um e com dez dias, "Todas" com bloqueio de uma pessoa. Prints no PR.
- [ ] **Step 5:** revisão de segurança dos arquivos tocados (`blockClashes` não mostra cliente de outra agenda a um profissional) e `graphify update .`.
- [ ] **Step 6: Commit** `docs: bloqueio de dias` e PR rascunho. Merge só com OK do Fernando. O worker também usa bloqueios (horário fixo): conferir que web e worker subiram depois do merge.
