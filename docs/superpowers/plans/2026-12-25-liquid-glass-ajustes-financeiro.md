# Liquid Glass em Ajustes, Financeiro e Equipe: plano

> Executar com superpowers:executing-plans, na própria sessão, sem segundo revisor (regra do projeto).

**Goal:** oito trocas aprovadas, só com a chave.
**Architecture:** peças de uso geral em `src/components/ui/`; cada tela escolhe entre a versão de hoje e a de vidro com `useGlass()`.
**Spec:** docs/superpowers/specs/2026-12-25-liquid-glass-ajustes-financeiro-design.md

- [ ] 1. `ui/Pergunta.tsx` em Sair, WhatsApp e Google. Teste: foco no Cancelar, Cancelar não chama a ação.
- [ ] 2. `ui/SelectCurto.tsx` (Folhinha) em `WalletSettingsForm`; `DueDayField` com Folhinha. Teste: valor vai no formulário, setas, Esc fecha só a lista.
- [ ] 3. `ui/Tubo.tsx` em `GoalTube` e `UsageCard`.
- [ ] 4. `ui/CoresVidro.tsx` em `ServiceForm`; `support/ui/FaqList.tsx`; `finance/GoalInput.tsx`.
- [ ] 5. `ui/Deslize.tsx` em `PayTeamSheet` e `RepriceSheet`. Teste: falha devolve a bolinha, sucesso chama uma vez.
- [ ] 6. e2e `vidro-ajustes.spec.ts`, fotos, fichas, suíte, PR.
