# Task 6: Documentação e conferência final

**Files:**
- Create: `docs/modulos/ultimas-acoes.md`
- Modify: `docs/modulos/README.md`, `docs/modulos/_ligacoes.md`, `docs/modulos/agenda/cartao-e-status.md` (o histórico agora registra concluído, falta e reabertura), `docs/modulos/avisos-push.md` (esses três não avisam), `docs/modulos/busca.md`

- [ ] **Step 1:** ficha curta: finalidade, de onde vem a lista, tabela do que cada Desfazer faz, motivos de bloqueio, cuidados (tipo novo em `EventKind` precisa de título e de regra em `rules.ts`; mensagem nunca sai sem a caixa). Se a regra do suporte por tela pedir texto, siga `docs/modulos/suporte.md`.
- [ ] **Step 2:** em paralelo: `pnpm typecheck`, `pnpm lint`, `pnpm test`. Depois os e2e `ultimas-acoes`, `historico-horario`, `agenda-dia`, `pagamento`, `shell`, `vidro-atendimento`, com `--trace off`. Tudo verde.
- [ ] **Step 3:** revisão de segurança: toda consulta em `withTenant`; `undoRecent` confere permissão no servidor; nenhum nome, telefone ou texto de mensagem em log; `EXPLAIN` das duas consultas da pílula usa os índices novos.
- [ ] **Step 4:** `graphify update .`; commit `docs(ultimas-acoes): ficha do módulo`; push e PR rascunho com prints. No PR: a migration roda no deploy do web, e o worker precisa de redeploy porque lê o histórico.
- [ ] **Step 5:** pare. Merge só com OK do Fernando, que valida a pílula e a folha no iPhone.
