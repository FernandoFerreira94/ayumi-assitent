# Tarefa 3: diálogo e layout
**Files:** criar `src/features/billing/ui/PlanNoticeDialog.tsx`, `tests/unit/plan-notice-dialog.test.tsx`, `tests/e2e/aviso-plano.spec.ts`; mudar `src/app/(app)/layout.tsx`, `docs/modulos/assinatura.md`, guia do suporte (`suporte-ia/guia/bubbly.ts`, planos).

**Consumes:** `PlanNotice`, `planNotice`, `planKeySql`, `dismissPlanNoticeAction`.
**Produces:** `PlanNoticeDialog({ notice }: { notice: PlanNotice })`.

- [ ] Teste do componente: espera `isBusy()`; mostra título e grupos ("O que o plano tem" sem keeps; "Novo para você", "O que saiu", "Continua com você"); na perda, a frase dos dados salvos; "Entendi" e Esc chamam a ação com `notice.key` e fecham; falha mostra erro com tentar de novo.
- [ ] Layout: a consulta que já existe ganha `plan_before`, a chave atual e se tem a Agenda automática; só com `paysPlan` e sem `readOnly`.
- [ ] E2E no celular: dona vê ganho e perda, "Entendi" e recarregar não traz de volta. Prints em 375, tablet e desktop.
- [ ] Ficha e guia, `graphify update .`, typecheck, lint, testes. Commit e PR rascunho.
