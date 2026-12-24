# Equipe · Recursos e telas

Parte da ficha [Equipe](../equipe.md).

## Recursos do salão e plano

Migration 0079.

- `tenant_features` (uma linha por salão, RLS `tenant_isolation` + FORCE): `commission_enabled`, `professional_sees_all_clients` (padrão false). Sem linha = padrões. `features/salon/features.ts`: `getFeatures(tx)` (além do RLS, filtra `tenant_id = app.tenant_id`: quem passa por cima do RLS não lê outro salão), `setFeatures(tx, patch)` (upsert parcial no salão ativo), `DEFAULT_FEATURES`.
- `tenants.plan` (`individual` | `empresa`, padrão individual, sem trava até a cobrança) e `tenants.addon_agenda_automatica` (ligado à mão no /admin). `app_user` só tem `UPDATE (plan)`.
- **Vagas pelo plano** (16/12): criar e reativar profissional passam por `billing/seats.ts#assertSeatAvailable`, na mesma transação e com a linha de `tenants` travada. Conta profissional **ativa**, não login: Individual 1; Empresa 3, 6 ou 10 pela faixa assinada (sem assinatura, 10); com descida agendada vale o menor (`seat-limit.ts`). Cheio devolve `BILLING_SEATS_FULL` com o limite em `field`. Quem já passou do limite não perde ninguém, só não adiciona. O plano **não muda mais sozinho** na 2ª ativa. Na tela, `SeatUpgradeSheet` (17/12) abre por cima de "Adicionar pessoa" e de "Reativar profissional": Individual com a cobrança desligada ou em cortesia só informa e leva ao suporte (só o admin muda o plano, ver [assinatura](../assinatura.md)); com cobrança, mostra as faixas e leva a `planSheetHref`; Empresa cheio oferece a próxima faixa; 10 vagas manda falar com o suporte. Gerente só vê o recado para a dona. A página `/equipe` passa `billingOn` (chave ligada e sem cortesia). Nos e2e o salão nasce no Empresa (opção `plano` do fixture).
- `/admin/uso` mostra a coluna Plano (só leitura, `usage-rules.planLabel`).
- Testes: `tests/db/tenant-features.test.ts`, `tests/db/migration-0079.test.ts` (banco descartável `assist_mig0079_test`).

## Folha da profissional
- `/equipe`: `TeamList.tsx` (lista com resumo e perfil, ver "Lista com resumo e perfil") e `ProfessionalSheet.tsx` (folha de edição; painel à direita no desktop via `AdaptiveSheet`). Selos: Dona roxo, Profissional verde, Gerente âmbar, Pendente cinza (`RoleBadge`); bolinha com as iniciais na cor (`Dot`, cores de `services/catalog.SERVICE_COLORS`). Gerente ou recepção sem profissional ligada aparece na lista como "não atende", com o selo do papel (nome vem de `membersOf`, que agora traz `user.name`).
- Folha: Nome e Cor, Horários (resumo; "Editar" abre o `HoursForm` dela), e só para a dona e fora da própria dona: Papel (com login ligado; `setMemberRole`), Vínculo (cada um abre os próprios campos: funcionária = salário + comissão %, parceira = % do salão com "fica com X%", aluguel = valor com máscara + período), Onde cai o dinheiro (conta da profissional desabilitada até o Mercado Pago) e "Este mês (mês)" (número grande: roxo a pagar, verde a receber; linhas por vínculo; comissão desligada = convite para Recursos). Trocar o vínculo mostra o aviso "recalcula o mês inteiro" e o toast de salvar repete. Um Salvar grava só o que mudou: `renameProfessional(id, { name, color? })` (sem `color` a cor fica), `setMemberRole`, `saveTerms`.
- O servidor só manda `terms`, `userId` e `month` para a dona (`team.terms`); o mês vem de `loadCommissions` (também com a comissão desligada, por causa do recebido; a linha da própria dona é pedida pelo id). `CommissionRow.workedDays` (dias com atendimento concluído dentro do período) alimenta "Dias trabalhados".
- Horários de outra profissional: `hours/actions.saveWorkingHours` aceita `professional-id` só de quem tem `team.manage` (dona e gerente) e confere que a profissional é do salão (RLS; senão `NOT_FOUND`). A profissional continua só com o dela.
- Testes: `tests/unit/professional-sheet.test.tsx`, `tests/db/team-sheet-actions.test.ts`, `tests/db/commission.test.ts`.

## Recursos do salão: tela
- `/recursos` (só a dona: `requireTenantFor` + `salon.features`): `salon/FeaturesPanel.tsx` (plano no topo, interruptores Comissão automática, Profissional vê todos os clientes e Calendário do salão, com toast; erro volta o interruptor; `SHORTCUTS` leva ao que se configura em outra tela: IA, link de agendamento, sinal, lista de espera e aniversário; `SOON` é só o que não existe: avaliação, anamnese e agenda automática). Ação `salon/actions.saveFeatures(patch)` (zod estrito: só os três campos booleanos; `FORBIDDEN` fora da dona). Desde o 2A não há linha em Ajustes: entra pelo menu (grupo Gestão, selo Admin com equipe), pelo passo a passo e pelo atalho da Gestão.
- Ajustes > Calendários da dona com 2+ profissionais ativas: cartão "Calendário do salão" (`salon/SalonCalendarChoice.tsx`, Todo o salão / Só os meus = `ownerCalendarAll`). Salão de uma pessoa não vê o cartão. Trocar a escolha não ressincroniza o que já está no Google: vale para os próximos atendimentos e os alterados (texto embaixo do interruptor e do cartão, `SALON_CALENDAR_NOTE`).
- Testes: `tests/unit/features-panel.test.tsx`, `tests/unit/features-actions.test.ts`, `tests/unit/salon-calendar-choice.test.tsx`, `tests/unit/settings-sections.test.ts`.

## Equipe e Recursos fora de Ajustes
- Rotas: `app/(app)/equipe` e `app/(app)/recursos` (mesmas páginas de antes). `/ajustes/equipe` e `/ajustes/recursos` só redirecionam, preservando a query (passo a passo, push e favoritos antigos). Ajustes ficou só para configurar; acompanhar a equipe é a Gestão ([gestao.md](../gestao.md)).
- Menu por intenção (`nav-items.navFor`): Equipe e Recursos no grupo Gestão; com 2+ ativas a dona vê o selo Admin em Recursos (e Financeiro, Planos). A gerente vê Equipe; a profissional, nenhum dos dois.
- `/equipe?p=<id>` abre o perfil do profissional (a `TeamList` lê o `?p=` ao montar); é o destino de "Vínculo e comissão" na folha da Gestão.
- e2e: `tests/e2e/equipe.spec.ts` chega à Equipe pelo menu do avatar e confere `/ajustes/equipe?x=1` → `/equipe?x=1`; a gerente em `/recursos` cai em `/agenda`. Ajudantes em `tests/e2e/salao.ts`.

## Lista com resumo e perfil
- Spec e plano: `docs/superpowers/arquivo/specs/2026-12-13-equipe-lista-perfil-design.md` (variação B da prancha). Sem migration.
- Lista (`team/TeamRow.tsx`): vínculo (só a dona), "agora" (Atendendo · cliente até HH / N hoje · livre às HH / Folga hoje / Ainda sem acesso ao app / Desativado), valor do mês (a pagar / a receber; a dona, sem saldo ou sem comissão = recebido), "N atend." e ocupação. Gerente vê só atendimentos e ocupação.
- Ficha (`team/TeamProfile.tsx`, `ProfileActions.tsx`, `TeamChart.tsx`; 24/12): a partir de `lg` fica ao lado da lista (em 768 px, com o menu lateral, não cabe); abaixo disso sobe numa folha. De cima para baixo: quem é, faixa do convite (sem acesso), "Agendar" + "WhatsApp" (só com telefone) + "Mais" ("Ver na Gestão" com 2+ ativas, "Desativar"; o dono só tem "Agendar"; desativado só "Reativar"), cartão do mês (some sem atendimento e sem valor; barras SVG só com 2+ meses de movimento; colocação e média só com 2+ ativas) e a lista "Cadastro" (com "Clientes" em folha própria). Esc com o "Mais" aberto fecha só o menu. Topo com gradiente na cor da pessoa nos dois temas. Com a chave do vidro (`useGlass`), `ProfileGlass.tsx` (React.lazy) troca Agendar, WhatsApp, "Mais", "Reenviar convite", valor do mês, ocupação e as cores (folha de edição) pelas peças do kit; o resto é igual. "Desativar" segue na folha de edição.
- As linhas do cadastro, a faixa do convite e "Desativar" abrem a `ProfessionalSheet` na seção (`focus: EditSection`, ids `sec-*`); Salvar e Cancelar voltam ao perfil. Convite de gerente pendente é uma linha da lista com "Cancelar"; "Convidar gerente" fica embaixo dela (o cartão "Gerentes" saiu).
- Regras puras em `team/overview.ts` (`nowStatus`, `positions`, `teamAverage`, `delta`, `rowMoney`, `hasTrend`, `showMonth`, `teamLine`, `hoursLine`); leitura em `team/overview-server.loadTeamOverview` (sem centavos; reaproveita `management` `proStats`/`blocksIn`/`openMinutes`).
- Posição = colocação no mês por concluídos entre ativos (empate divide; com 1 ativo não há). Folga = sem expediente hoje depois de pausa e bloqueios e sem atendimento. Falta não entra no "agora" nem na contagem de hoje.
- Testes: `tests/unit/team-overview.test.ts`, `tests/unit/team-list-overview.test.tsx`, `tests/db/team-overview.test.ts`, `tests/e2e/equipe.spec.ts`.

## Tour de Recursos
- `/recursos` tem tour de 2 balões (`PageTourGate id="recursos"`): alvos `data-tour="rec-lista"` (lista de interruptores) e `rec-comissao` (linha da comissão) em `FeaturesPanel.tsx`. E2e: `tour-paginas.spec.ts`.
