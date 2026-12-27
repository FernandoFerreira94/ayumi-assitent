# Tarefa 8: Privacidade, limpeza e fichas

**Files**
- Modify: `src/features/retention/run.ts`, `src/features/clients/core.ts` (anonimizar), exportação e exclusão de conta, `src/lib/legal.ts` e a página de privacidade, `src/features/suporte-ia/guia/{whatsapp.ts,bubbly.ts,equipe.ts}`, `docs/modulos/{README.md,bolha.md,whatsapp.md,agendamento-online.md,plano-empresa.md}`, `docs/superpowers/README.md`
- Create: `docs/modulos/agenda-ia.md`
- Test: `tests/db/{retention,export-data,clients-delete}*.test.ts` (casos novos)

**Decisões**
- Limpeza diária: conversa sem `client_id` parada há 30 dias sai com as mensagens; `ai_runs` sai com 365 dias.
- Anonimizar o cliente apaga a `ai_conversations` dele. A exportação inclui a configuração e as mensagens da IA, sem `ai_runs`.
- Privacidade: a IA lê as mensagens para agendar, o provedor é a Anthropic, e a conversa de quem não virou cliente fica 30 dias.
- Guia do suporte: explica onde liga e diz que ainda está em teste com contas convidadas.

- [ ] **1. Testes (falham):** 31 dias sem cadastro some, 29 fica, de cliente fica; anonimizar remove a conversa; exportação não traz dado de outra conta.
- [ ] **2. Implementar** e rodar. Esperado: PASS.
- [ ] **3. Suíte inteira:** `pnpm typecheck && pnpm lint && pnpm test`, e2e da tela e `graphify update .`
- [ ] **4. Commit:** `Agenda automática: privacidade e fichas`. Fechar e abrir o **PR 3**.
