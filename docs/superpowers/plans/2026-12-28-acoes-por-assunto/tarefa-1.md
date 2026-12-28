# Tarefa 1: tirar o repetido e corrigir os 3 erros

**Files**
- Modify: `src/features/public-booking/online/{OnlineScreen,PayWays,sheets}.tsx`, `src/app/(app)/ajustes/agendamento/page.tsx`, `src/features/payments/actions.ts`
- Modify: `src/app/(app)/pagamentos/page.tsx`, `src/features/payments/ui/{DepositModeCard,PaymentRules}.tsx`
- Create: `src/features/wallet/PackageValidity.tsx`; Modify: `src/app/(app)/planos/page.tsx`
- Modify: `src/features/finance/team/ui/TeamPanel.tsx`, `src/components/nav/connections.ts`
- Modify: `src/features/team/permissions.ts`, `src/features/hours/{actions.ts,HoursForm.tsx}`, `src/app/(app)/ajustes/expediente/page.tsx`, `src/features/settings/summary.tsx`
- Test: `tests/unit/{online-screen,connections,finance-team-tab}.test.tsx`, `tests/unit/{package-validity,payment-rules}.test.tsx` (novos), `tests/db/hours-target.test.ts` (novo), e2e `agendamento-online`, `vidro-link`, `pagamentos-ajustes`, `pacotes`, `ajustes`

**Interfaces**
- `PayWays({ view, busy, onDeposit, onPayFull })`: perde `onUse` e `onOpen`.
- `DepositModeCard` ganha `fromLink?: boolean`: conecta por `/api/payments/mercadopago/connect?de=link` (o callback já volta para `/ajustes/agendamento?mp=`).
- `PackageValidity({ settings }: { settings: WalletSettings })`: linha que abre `WalletSheet` com `parts: ["package"]`.
- `hoursAgendaId(actor: Actor): string | undefined` em `permissions.ts`: `actor.professionalId ?? undefined`.

- [ ] **1. Agendamento online só mostra.** Teste em `online-screen.test.tsx`: com Mercado Pago em uso há um link "Mudar como você recebe" para `/pagamentos?aba=configurar&de=link`, e não há botão "Usar", "Conectar", "Cadastrar" nem "Mudar o valor do sinal"; sem nada em uso, o link diz "Escolher como você recebe"; "Cobrar ao agendar" e "Cliente pode pagar tudo" continuam salvando. Ver falhar, implementar: uma linha (ícone, meio em uso, estado, "Mudar"). Conexão caída continua com o aviso âmbar. Remover `ConectarSheet`, `MercadoPagoSheet`, `PixSheet`, `SinalSheet` e as actions que ficarem sem uso (`savePixKeyAction`, `setDepositPctAction`), com os testes delas. O aviso de volta (`?mp=`) fica.
- [ ] **2. Pagamentos volta para quem chamou.** `/pagamentos` lê `de`; com `de=link`, `backHref="/ajustes/agendamento"` e `fromLink`. O `router.replace` da volta do Mercado Pago não muda.
- [ ] **3. Configurar sem pacotes.** Teste `payment-rules.test.tsx`: aparecem Sinal sugerido, Chave Pix, Taxa do cartão e Cancelamento e falta; não aparecem "Validade dos pacotes" nem "Pacotes e promoções".
- [ ] **4. Validade em Pacotes.** Teste `package-validity.test.tsx`: mostra "Validade dos pacotes" e "90 dias"; tocar abre a folha com "Validade padrão". Na página `/planos`, na aba Pacotes, só quando `own` é nulo.
- [ ] **5. Link da equipe.** Em `finance-team-tab.test.tsx`: "Pagar a equipe em Pagamentos" tem `href="/pagamentos?aba=equipe"`.
- [ ] **6. Localização.** Em `connections.test.tsx`: com e sem endereço, `href` é `/ajustes/notificacoes#localizacao` e `ok` é igual a `location`. Tirar `hasAddress` de `ConnectionInput`, `useConnections`, dos menus e de `menu-data.ts` se ninguém mais usar.
- [ ] **7. Expediente de quem é.** Teste de banco `hours-target.test.ts`: responsável ligado à 2ª pessoa grava o expediente da 2ª, e o da 1ª não muda; gerente sem agenda grava o da 1ª, como hoje; profissional grava o próprio; `professional-id` de outra pessoa segue exigindo `team.manage`. Trocar `ownAgendaId` por `hoursAgendaId` só no expediente (action, página, resumo de Ajustes). Com 2 ou mais ativas, a página mostra "Horário de <primeiro nome>" (`HoursForm` ganha `title?: string`) e, para quem abre `/equipe`, o link "Horários da equipe".
- [ ] **8. Fechar.** Fichas, guia do suporte e e2e; `pnpm typecheck && pnpm lint && pnpm test`; commit e PR.
