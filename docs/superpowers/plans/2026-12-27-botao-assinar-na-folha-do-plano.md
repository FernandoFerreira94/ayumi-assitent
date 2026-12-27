# Botão de assinar na folha do plano Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Em Ajustes > Plano, tocar num plano leva ao pagamento daquele plano.

**Architecture:** `PlanDetailSheet` ganha o link; `payHref` (já existe) monta `/assinar?plano=&ia=&periodo=`. Nenhuma regra de cobrança muda (a primeira cobrança já é depois do teste).

**Tech Stack:** Next.js, React, Vitest + Testing Library.

**Spec:** pedido do Fernando em 27/12; desenho aprovado na thread (este arquivo).

## Global Constraints

- Sem link com o cadastro fechado (`checkoutOpen` falso), em cortesia, nem no app das lojas.
- Só plano que a conta pode comprar: Individual na conta Individual, faixa do Empresa na conta Empresa. Agenda automática sem link.
- Textos: "Assinar este plano" (teste, sem plano, pendente, cancelada, só consulta) e "Mudar plano ou período" (ativa sem cancelamento agendado).

## Review Focus

- Atrasada (`past_due`) e cancelamento agendado: sem link na folha.

---

### Task 1: link na folha do plano

**Files:**
- Modify: `src/features/billing/ui/PlanDetailSheet.tsx`, `src/features/billing/ui/MyPlan.tsx`, `docs/modulos/assinatura.md`
- Test: `tests/unit/my-plan.test.tsx`

**Interfaces:**
- Produces: `PlanDetailSheet` recebe `action: "subscribe" | "change" | null`.

- [ ] Testes: trial Individual anual → link "Assinar este plano" = `/assinar?plano=individual&ia=0&periodo=a`; Empresa faixa 4 a 6 → `plano=empresa_4_6&periodo=m`; ativa → "Mudar plano ou período" = `/assinar`; cadastro fechado, courtesy, past_due, ativa cancelando, Agenda automática, Empresa em conta Individual → sem link na folha.
- [ ] `npx vitest run tests/unit/my-plan.test.tsx` falha.
- [ ] Implementar; rodar de novo, passa.
- [ ] Atualizar `docs/modulos/assinatura.md` (linha de `/ajustes/plano`) e commit.
