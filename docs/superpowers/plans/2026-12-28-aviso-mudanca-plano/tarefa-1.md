# Tarefa 1: regra pura
**Files:** criar `src/features/billing/plan-change.ts`, `tests/unit/plan-change.test.ts`.

**Produces:**
```ts
type PlanKey = PlanId | "gratis:individual" | "gratis:empresa";
const PLAN_KEYS: readonly PlanKey[];
type PlanNotice = { key: PlanKey; kind: "gained" | "lost"; title: string; news: string[]; lost: string[]; keeps: string[] };
function planNotice(before: string | null, now: PlanKey, facts: { agenda: boolean; officialWhatsapp: boolean }): PlanNotice | null;
```
- [ ] Teste falhando, com estes casos:
  - `gratis:individual` → `gratis:empresa`: gained, título "Seu plano agora é o Empresa", news com "Equipe de até 10 pessoas", keeps com os itens do Individual; com `agenda`, lost = ["Agenda automática (por enquanto, só no Individual)"].
  - `gratis:individual` → `individual`: gained, news = Individual inteiro, keeps vazio.
  - `gratis:empresa` → `empresa_2_3`: gained, news = itens do Empresa e do Individual, "Equipe de até 3 pessoas".
  - `empresa_2_3` → `empresa_4_6`: news só ["Equipe de até 6 pessoas"]; com `officialWhatsapp`, mais "2.400 mensagens por mês no WhatsApp oficial".
  - `empresa_4_6` → `empresa_2_3`: lost ["Equipe de até 6 pessoas (agora são até 3)"].
  - `empresa_4_6` → `individual` e `gratis:empresa` → `gratis:individual`: lost = itens do Empresa, keeps = Individual.
  - null, igual, `individual` → `gratis:individual`, `empresa_2_3` → `gratis:empresa` e texto desconhecido: null.
  - nenhum texto tem "R$" nem "Mercado Pago".
- [ ] Implementar com `entitlementsFor` para pessoas e mensagens. Rodar, passar, commit.
