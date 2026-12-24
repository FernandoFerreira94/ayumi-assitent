# App do iPhone sem preço: plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** no app da loja em iPhone e iPad, nenhuma tela mostra preço do Bubbly nem convida a assinar.

**Architecture:** uma função pura reconhece o app do iPhone pelo user agent; um hook a expõe às telas. "Meu plano" ganha um componente próprio para a loja, em vez de condições espalhadas em `PlanCard`, `ReadOnlyCard` e `PlanDetailSheet`.

**Tech Stack:** Next.js 16, React, Vitest, Testing Library.

**Spec:** `docs/superpowers/specs/2026-12-23-ios-sem-preco-design.md`

## Global Constraints
- Nenhuma dependência, migration ou variável nova.
- Navegador, PWA e Android iguais: os testes atuais passam sem mudar asserção, menos os textos dos avisos (tarefa 2).
- No app do iPhone não aparece: `R$` de plano, "Assinar", "Reativar", "Escolher plano", "Mercado Pago" (em Meu plano), "Grátis até", "sem cartão", nem link ou frase que mande pagar em outro lugar.
- Textos em pt-BR. Cor só por token. Alvos de toque de 44 px ou mais.

## Review Focus
1. iPad se apresenta como Macintosh: também conta como iPhone (tarefa 1).
2. Safari no iPhone e PWA: continuam com preço (tarefa 1).
3. Primeira pintura vinda do servidor já sai sem preço, sem piscar (tarefa 1).
4. Conta só para consulta: exportar, apagar e ver a agenda continuam, sem beco sem saída (tarefa 1).
5. Endereço com escolha do site (`?plano=...`) ou `?voltou=1` aberto no app: não abre a folha de assinar (tarefa 1).

### Tarefa 1: reconhecer o app do iPhone e a tela Meu plano

**Files:**
- Modify: `src/features/install/platform.ts`, `src/features/install/useNativeShell.ts`
- Create: `src/features/billing/ui/StorePlan.tsx`
- Modify: `src/features/billing/ui/MyPlan.tsx`, `src/features/billing/ui/PlanDetailSheet.tsx` (só exportar `INCLUDES`), `src/app/(app)/ajustes/plano/page.tsx`
- Test: `tests/unit/install-platform.test.ts`, `tests/unit/store-plan.test.tsx`

**Interfaces (produz):**
- `isIosStoreApp(userAgent: string): boolean` = `isNativeShell(ua) && !/Android/.test(ua)`
- `useIosStoreApp(server?: boolean): boolean`, no mesmo molde de `useNativeShell`
- `StorePlan({ view }: { view: PlanView })`
- `MyPlan` ganha `iosStore?: boolean` (palpite do servidor, pelo cabeçalho `user-agent` lido em `page.tsx`) e devolve `<StorePlan>` quando `useIosStoreApp(iosStore)` for verdadeiro. Separe em dois componentes se for preciso para respeitar a regra dos hooks.

**Conteúdo de `StorePlan`:**
- Cartão: "Seu plano", nome da conta (`Empresa` ou `Individual`), selo com a situação e a lista `INCLUDES` do plano.
- Selo: `off`, `active` e `none` = "Ativo"; `courtesy` = "Cortesia"; `trial` = "Em teste até dd/mm"; `pending` = "Em confirmação"; `past_due` = "Pagamento pendente"; `canceled` = "Cancelado"; `read_only` = "Só consulta até dd/mm".
- `cancelAtPeriodEnd` ou `canceled` com data: "Você continua usando até dd/mm/aaaa. Nada é apagado."
- `read_only`: "Você ainda consegue ver a agenda e os clientes.", `ExportDataButton`, `DeleteAccountSheet` e "Ver minha agenda".
- `active` sem cancelamento: "Cancelar assinatura" abre `CancelFlow`. Confira o fluxo por dentro: a oferta não pode mostrar preço nem levar a outro plano; se mostrar, passe pela confirmação direta.
- `off` e `courtesy`: botão de troca grátis para o outro plano com `setFreePlanAction`; `BILLING_SEATS_EXCEED` mostra o mesmo aviso de equipe de `PlanDetailSheet`.

- [ ] Testes de `isIosStoreApp`: iPhone com `BubblyApp/0.1` = true; Macintosh com `BubblyApp/0.1` = true; Android com `BubblyApp/0.1` = false; Safari do iPhone sem `BubblyApp/` = false.
- [ ] Testes de `StorePlan`, um por estado de `PlanView["state"]`: o texto da tela não casa com `/R\$|assinar\b|reativar|escolher plano|mercado pago|grátis até|cartão/i`; `read_only` tem "Exportar", "Excluir" e "Ver minha agenda"; `active` tem "Cancelar assinatura".
- [ ] Teste de `MyPlan` com `iosStore` e `choice` preenchido: nenhuma folha aberta. Teste com `renderToString` e `iosStore`: o HTML do servidor não tem `R$`.
- [ ] Rodar e ver falhar: `pnpm vitest run tests/unit/install-platform.test.ts tests/unit/store-plan.test.tsx`
- [ ] Implementar, rodar de novo com `tests/unit/my-plan.test.tsx` e `tests/unit/billing-plan-ui.test.tsx`: tudo passa.
- [ ] Commit: `feat(planos): Meu plano sem preço no app do iPhone`

### Tarefa 2: as outras telas e os avisos

**Files:**
- Modify: `src/features/team/SeatUpgradeSheet.tsx`, `src/features/billing/ui/AccountClosed.tsx`, `src/features/shell/TopBanner.tsx`, `src/features/billing/ui/ProfilePlanCard.tsx`, `src/features/salon/FeaturesPanel.tsx`, `src/features/launch/LaunchNotice.tsx`, `src/features/billing/trial-notice.ts`, `src/features/billing/notify.ts`, `docs/modulos/apps-loja.md`
- Test: `tests/unit/ios-store-texts.test.tsx`, `tests/unit/billing-trial-notice.test.ts`

**Interfaces (consome):** `useIosStoreApp()` da tarefa 1. Se uma dessas telas aparecer já na primeira pintura, leve o palpite do servidor pelo mesmo caminho da tarefa 1.

**No app do iPhone:**
- `SeatUpgradeSheet`: sem faixa de preço. Sem cobrança: mantém "Mudar para Empresa", com o texto "Muda na hora." e sem o seletor de tamanho. Com cobrança: "O plano desta conta não tem vaga para mais uma pessoa." e "Entendi".
- `AccountClosed`: a linha do plano some; "Começar de novo" e o suporte ficam.
- `TopBanner`: o link vira "Ver plano".
- `ProfilePlanCard`: `off` vira "Ativo"; botão "Ver meu plano".
- `FeaturesPanel`: "Ver meu plano"; some "liberado para teste".
- `LaunchNotice`: não aparece.

**Para todos (aviso no celular):**
- 3 dias: corpo "Veja os detalhes em Meu plano."
- Último dia: corpo "Depois a conta fica só para consulta. Veja os detalhes em Meu plano."
- Cobrança recusada: corpo "Veja os detalhes em Meu plano."

- [ ] Testes: cada tela, com o user agent do iPhone da loja, não casa com a expressão proibida da tarefa 1; com o user agent do Safari, o texto de hoje continua.
- [ ] Rodar e ver falhar, implementar, rodar com `seat-upgrade-sheet`, `features-panel`, `billing-plan-ui`, `billing-trial-notice`.
- [ ] Varredura final: `git grep -n "ajustes/plano\|LAUNCH_FREE\|LAUNCH_NOTICE\|formatBRL(priceCents" -- src`. Todo ponto que aparece no app do iPhone está coberto; anote no relatório os que ficaram de fora e por quê.
- [ ] Atualizar a "Regra de loja" em `docs/modulos/apps-loja.md` e o módulo da assinatura, se citar "Meu plano".
- [ ] `pnpm typecheck`, `pnpm lint` e a suíte unitária: tudo passa.
- [ ] Commit: `feat(planos): tirar preço e assinatura das outras telas do iPhone`
