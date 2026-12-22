# Equipe · Comissão e recebimento

Parte da ficha [Equipe](../equipe.md).

## Vínculo e comissão

Migration 0080.

- Colunas em `professionals`: `bond` (`employee` | `partner` | `rent`, padrão employee), `commission_pct` e `salon_pct` (`numeric(5,2)`, 0 a 100), `salary_cents` e `rent_cents` (≥ 0), `rent_period` (`day` | `week` | `month`), `payout_to` (`salon` | `professional`, padrão salon), `terms_saved_at` (gravado por `saveTerms`; passo a passo do Empresa). Quem já existia ficou funcionária, sem comissão, dinheiro no salão.
- Regras puras em `team/terms.ts`: `validateTerms` (só os campos do vínculo escolhido ficam; parceria exige `salonPct`; aluguel exige valor > 0 e período; `payoutTo: "professional"` = `NEEDS_MERCADO_PAGO` até o segmento 5; erro de campo = `VALIDATION` com `field`), `shareOf` (parte da profissional com `Math.round`, o salão fica com o resto: funcionária = comissão %, parceira = 100 − % do salão, aluguel = 100%), `rentDue(terms, dias, [início, fim)?)` (valor x dias, semanas ISO ou meses distintos com atendimento; com o período, dia e mês contam só os dias dentro dele e cada semana ISO é do mês da sua quinta-feira, `isoThursday`, então a semana que cruza o mês é cobrada uma vez só).
- Para a folha da equipe: `team/commission-server.loadCommissions(tenantId, "YYYY-MM", professionalId?)` (lê a profissional da dona fora da transação, `ownerProfessionalOf`, e a deixa fora da lista; pedida pelo id, vem).
- `team/commission.commissionsForMonth(tx, "YYYY-MM", professionalId?, ownerProfessionalId?)` (limites do mês em Brasília via `finance/period.monthRange`; é o que a folha "Este mês" usa) e `commissionsInRange(tx, [from, to), professionalId?)` (instantes com limites no fuso do salão, nunca em UTC): uma consulta agrupada por profissional (ativas + quem teve atendimento no período). Recebido = `paidCentsOf` dos concluídos + soma dos `retained` das faltas (sinal retido entra na base). Cancelado não entra. Dias trabalhados (aluguel) = dias com atendimento **concluído** (falta não conta: decisão da revisão), `distinct date(starts_at at time zone 'America/Sao_Paulo')`, lidos com 7 dias de folga em cada ponta para a semana do aluguel achar a quinta dela. Saldo: dinheiro no salão = parte dela − aluguel; dinheiro na conta dela = −(parte do salão + aluguel). `direction` pelo sinal do saldo (`pay_professional` ≥ 0). Salário só informativo. O mês inteiro usa o vínculo atual (sem histórico).
- `team/actions.saveTerms(professionalId, terms)`: só a dona (`team.terms`); profissional de outro salão = `NOT_FOUND` (RLS). Tela: Vínculo na folha da profissional (Task 6). `tenant_features.commission_enabled` não trava o cálculo: a tela decide se mostra.
- Testes: `tests/unit/terms.test.ts`, `tests/db/commission.test.ts`, `tests/db/migration-0080.test.ts` (banco descartável `assist_mig0080_test`).

## Período do fechamento e "Como recebe"

Migration 0100.

- `tenant_features.payroll_period` (`weekly` | `biweekly` | `semimonthly` | `monthly`, padrão mensal) e `payroll_anchor` (segunda de partida da quinzena de 2 semanas). `Features.payrollPeriod/payrollAnchor` em `salon/features.ts`; `setPayrollConfig` zera a âncora fora do `biweekly` e, sem âncora, grava a segunda da semana atual.
- Action `setPayrollPeriod(kind, anchor?)` em `salon/actions.ts` (`payroll.manage`, só a dona; grava mesmo com a comissão desligada). Tela: linha "Fechamento da equipe" em Recursos (`salon/PayrollPeriodRow.tsx`, folha com as 4 opções), só com a comissão ligada.
- `professionals.payout_method/payout_details`: regra pura em `team/payout.ts` (`validatePayout`: Pix 1–140, transferência e outro exigem detalhe até 200, dinheiro grava null). `savePayout` (`payroll.manage`) e `listPayouts`/`writePayout` em `team/core.ts`. A folha da profissional ganha a seção "Como recebe" e o perfil na Equipe a linha "Como recebe", só para a dona: o servidor não manda o dado à gerente.
- LGPD: "Baixar meus dados" ganhou a planilha `equipe` (nome, como recebe, dados de pagamento); o dado some com a profissional/conta pela cascata do salão (desativar uma profissional só a esconde, o dado fica).
- Testes: `tests/unit/payout.test.ts`, `tests/db/payroll-config.test.ts`.

## Fechamento e "Como recebe"
- A folha da profissional na Equipe tem "Como recebe" (Pix, dinheiro, transferência, outro; só a dona vê). O período do fechamento fica em Recursos > "Fechamento da equipe". Quem fecha e paga: [fechamento.md](../fechamento.md).
- e2e do fluxo completo: `tests/e2e/fechamento.spec.ts`.

## Folha da profissional: "Como trabalha" (pagamentos da equipe)
- Só a dona vê: vínculo (Funcionária, Parceira, Aluguel do espaço), "Pagar a cada" (`setProfessionalPeriod`; escolher o padrão do salão grava null; só com a comissão ligada), "Cliente paga em" e "Como recebe". No aluguel: aviso de privacidade e "Este mês" sem o "Recebido" (o faturamento é dela). Os valores nem saem do servidor: `team/commission.monthSummaryOf` manda `receivedCents`, `professionalCents` e `salonCents` como null no aluguel (a tabela da Equipe mostra "—").
- "Cliente paga em" usa `team/payout.ownPixKey`, a mesma regra de `payments/receiver.receiverOf`: aluguel com Pix em "Como recebe" = Pix dela; o resto = conta do salão.
- `saveMyPix(chave)`: quem aluga grava a própria chave em Meus números (`payroll.own`, profissional do login, só vínculo `rent`, chave reconhecida por `wallet/pix-brcode.normalizePixKey`). Nos outros vínculos "Como recebe" é só da dona (`savePayout`).

## Chave de ofertas no contrato

Migration 0138.

- `professionals.can_own_offers` ("Pode criar os próprios pacotes e promoções"): grupo "Planos" da `ProfessionalSheet`, gravada por `saveTerms` (só a dona). null = segue o vínculo (parceira e aluguel podem, CLT não).
- `/planos` saiu de `HIDDEN_FOR_PROFESSIONAL`: página e menu usam `canOpenPlans(role, chave)` (`menu-data.ownsOffers`). Regras em [carteira/pagina-planos.md](../carteira/pagina-planos.md), "Escopo por profissional".
- Desligar a chave ou desativar a profissional pausa ofertas (`features/wallet/offer-actor.ts`).
