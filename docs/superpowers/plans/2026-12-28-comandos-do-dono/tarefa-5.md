# Tarefa 5: contatos no Admin, limpeza e fichas

**Files:**
- Create: `src/features/comandos-dono/ui/LeadList.tsx`
- Modify: `src/features/comandos-dono/admin-actions.ts`, `src/app/admin/suporte/page.tsx`, `src/features/admin/audit.ts`, `src/features/retention/run.ts`, `docs/modulos/{suporte,bolha,admin,README}.md`, `docs/modulos/assinatura/fluxo-e-teste-gratis.md`
- Test: `tests/unit/comandos-dono-leads.test.tsx`, `tests/db/retention.test.ts`

**Interfaces**
- Produces: `listLeads(): Promise<LeadRow[]>` (50 mais novos, com `requireAdmin`), `deleteLead(id: string): Promise<ActionResult>` (registro `lead_deleted`, "Excluiu um contato salvo").

- [ ] **1. Testes que falham.** Lista: mostra nome, telefone e a situação ("30 dias reservados", "Conta criada", "Boas-vindas enviadas"); vazia: "Nenhum contato salvo ainda."; excluir pede confirmação e trata erro. Retenção: contato sem conta há 181 dias sai, há 179 fica, com conta fica; pedido de 91 dias sai.
- [ ] **2.** `pnpm vitest run tests/unit/comandos-dono-leads.test.tsx tests/db/retention.test.ts`: FAIL.
- [ ] **3. Implementar** o bloco "Contatos salvos" e as duas limpezas. Idade do contato = `updated_at`. Botão de excluir com texto de ajuda (o teste de ajuda ao segurar exige) e `confirmIdentity`, como toda exclusão.
- [ ] **4.** Conferir se a política de privacidade cobre contato de interessado passado pessoalmente. Se não cobrir, propor o texto ao Fernando no PR, sem publicar sozinho.
- [ ] **5.** Fichas atualizadas, `pnpm typecheck && pnpm lint && pnpm test`: tudo passa. `graphify update .`. Commit `feat(admin): contatos salvos pelo dono`.
- [ ] **6. Depois do merge, com o Fernando:** salvar o número no Admin, conferir se o aviso chegou e testar o fluxo inteiro com um segundo número dele.
