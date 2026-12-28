# Gestão e Meus números (segmento 2A)

**Finalidade:** acompanhar a equipe. **Gestão** (`/gestao`, dona e gerente) mostra o que cada profissional produziu no período, quanto a equipe vai receber, a ocupação e onde sobra horário; **Meus números** (`/meus-numeros`, profissional) mostra só os números dela. Exportar (dona) gera PDF (página de impressão) e planilha (CSV). Ajustes ficou só para configurar; Equipe saiu de Ajustes para `/equipe` (as regras ficam lá; a tela Recursos saiu em 28/12) (ver [equipe.md](equipe.md)). Spec: `docs/superpowers/arquivo/specs/2026-12-04-gestao-fechamento-design.md`; plano: `docs/superpowers/arquivo/plans/2026-12-04-seg2a-gestao.md`. Sem tabela nova (o fechamento do mês, 2B, terá plano próprio).

## Arquivos
- `features/management/core.ts` (regras puras, sem banco): `exportSubtitle` (texto do Exportar conforme `seeMoney`), `shiftOf` (manhã < 12h, tarde 12h–18h, noite ≥ 18h; a fronteira mora só aqui), `openMinutes(hours, blocks, [from, to], now)` (expediente com pausa descontada, menos bloqueios unidos, só até agora), `occupancy`, `noShowRate`, `freeSlotsTip`, `tipLabel`, `settlementOf` (acerto sem sinal + "a pagar"/"a receber", usado pela planilha e pela `ProList`).
- `features/management/queries.ts` (sempre dentro de `withTenant`): `proStats`, `bookedByHour`, `blocksIn`, `topServices` (os 3 mais feitos, agrupados pelo **id** do serviço com o nome atual: dois serviços de mesmo nome não se somam), `countNewClients`, `nextBlockStart`, `bondOf`.
- `features/management/load.ts`: `loadManagement(me, range, label)` (dona e gerente; profissional = `FORBIDDEN`) e `loadMyNumbers(me, range, prevRange, label, now, { byClosing, closingId })` (profissional, pela `ownAgendaId(me)`, nunca um id vindo do navegador) com `loadMyPayrollPeriods` (períodos de fechamento dela; null com a comissão desligada).
- `features/management/period.ts`: `?p=` (`atual`, `anterior` ou `AAAA-MM-DD_AAAA-MM-DD`; inválido ou intervalo com mais de 366 dias volta ao mês atual; com o fechamento da equipe `atual`/`anterior` são os períodos de fechamento, na Gestão da dona e em Meus números da profissional), `rangeLabel` (rótulo do intervalo: "03/11 a 20/11" no ano corrente; com o ano nas duas pontas, "20/12/2026 a 05/01/2027", se alguma cai em outro ano; usado também pela lista "Ver atendimentos"), `ddmm`, `previousPeriod`, `periodPhrase` ("em dezembro", "em 1 a 15 dez"; "de 03/11 a 20/11" só para datas escolhidas), `periodParam`. Fuso America/Sao_Paulo via `finance/period.monthRange` e `lib/dates`.
- `features/management/csv.ts`: `toCsv` (";" e BOM UTF-8, valores sem milhar; sem `seeMoney` as colunas Recebido, Parte, Acerto e Situação nem existem; célula com cara de fórmula ganha `'` pelo `csvCell` de `salon/export-csv.ts`) e `exportFilename` (`gestao-AAAA-MM.csv`).
- UI (`features/management/ui/`): `ManagementView` (um número grande, chips de período, lista e mapa), `ProList` (lista no celular, tabela no `md+`), `ProSheet` (folha da profissional), `FreeHeat` (mapa dia × turno), `PeriodChips`, `ExportSheet`, `MyNumbersView`, `Stat`.
- Telas: `app/(app)/gestao` e `app/(app)/meus-numeros` (com `loading.tsx` e `error.tsx`), `app/(print)/gestao/imprimir` (página de impressão), rota `app/api/gestao/planilha` (CSV).
- Menu: `components/nav/nav-items.ts` (`navFor(role, activePros)`), `menu-data.ts` (`activePros` = profissionais ativas agora).

## Regras
- **Dinheiro**: `seeMoney` = dona (`canSeeMoney`) **e** comissão ligada (`tenant_features.commission_enabled`). Sem isso a comissão nem é calculada e todo campo de centavos sai `null` do servidor (a gerente nunca recebe R$, nem com a comissão ligada). Profissional recebe só o próprio (parte dela ou aluguel). **Aluguel** (D1): para o salão, `loadManagement` manda recebido, parte e ticket como `null` (tela, planilha e impressão mostram "—"/vazio); o acerto continua (aluguel menos o que o salão segurou). Meus números dela não muda. Com `seeMoney`, quem não tem linha em `commissionsInRange` (inativa só com atendimentos confirmados no período) vem com recebido, parte e saldo **0** (R$ 0), nunca `null`/"—". O número grande é "A pagar à equipe" com `seeMoney`; senão "Ocupação do salão". Dona com a comissão desligada vê o atalho "Ligue a comissão em Regras da equipe".
- **Exportar** (botão, página de impressão e CSV) é só da **dona** (`canSeeMoney`), com ou sem comissão. Com a comissão desligada sai **sem nenhum dinheiro**: o CSV só com Profissional, Vínculo, Atendimentos, Ocupação e Faltas (`toCsv` olha `view.seeMoney`, não depende só dos `null` do loader) e a impressão sem "a pagar à equipe", Recebido e Acerto. Gerente e profissional: o botão não aparece, `/gestao/imprimir` volta para `/gestao` (profissional vai a `/meus-numeros` passando pela Gestão) e `/api/gestao/planilha` responde 403 (sem login, 401).
- **Ocupação** = minutos agendados / minutos de expediente aberto, os dois cortados no "agora". Sem minuto aberto (dia ou mês todo bloqueado) = `null`, mostrado "—" (nunca divisão por zero nem 100% falso). Profissional sem linhas em `working_hours` usa o horário padrão de `getHours` (o mesmo que a agenda e a reserva aceitam), então tem ocupação.
- **Faltas** = faltas / (concluídos + faltas); `null` sem nenhum encerrado.
- **Sobra horário** (`freeSlotsTip`): as duas células dia × turno menos ocupadas, só com expediente. Só há dica se a pior estiver abaixo de 50%; a segunda entra (juntando os dias, mesmo turno) só se também estiver abaixo de 50%. Link para Vagas.
- **Folha da profissional** (`ProSheet`): números dela no período; R$ só com `seeMoney`. "Ver atendimentos" abre `/agendamentos?profissional=<id>&de=AAAA-MM-DD&ate=AAAA-MM-DD` (o período carregado, fim inclusive): só os atendimentos dela no intervalo, passado incluído, com os mesmos status que a Gestão conta (sem cancelados). A página confere no banco que a profissional é do salão; id inválido, de outro salão ou intervalo > 366 dias cai na lista normal. A profissional não abre `/agendamentos`; a gerente vê a lista sem R$. A lista traz mais itens que o número "atendimentos" da folha (que conta só concluídos): cada linha mostra o status. "Vínculo e comissão" / "Ver na Equipe" abre `/equipe?p=<id>` (a `TeamList` abre a folha dela).
- **Meus números**: retornos para chamar levam a `/clientes#para-chamar`; horários a `/ajustes/expediente`; variação compara com o período anterior (`previousPeriod`), sempre com ▲/▼ e na cor do que é bom para quem vê: a parte dela subiu = verde (`text-ok`), caiu = vermelho (`text-fail`). O cartão do mês do Painel já segue a mesma regra.
- **Selo Admin**: 11px, `text-wait` sobre `bg-wait-bg` (contraste 5,2:1, AA).
- **Menu por intenção** (`navFor`): grupos Início, Agenda, Gestão (Gestão, Equipe, Clientes, Serviços, Financeiro) e Conta (Ajustes, Planos). Gestão só aparece com 2+ profissionais ativas (contagem atual, não `tenants.plan`; desativar a 2ª tira o item e o selo). Com equipe, a dona vê o selo **Admin** em Financeiro e Planos. Profissional: o grupo vira "Meu trabalho" com Meus números (sem Gestão, Equipe).

## Papéis e redirecionamentos
| | Dona | Gerente | Profissional |
|---|---|---|---|
| `/gestao` | sim (R$ com a comissão ligada); < 2 ativas → `/financeiro` | sim, sem R$; < 2 ativas → `/agenda` | → `/meus-numeros` |
| `/meus-numeros` | → `/gestao` | → `/gestao` | sim, só o dela |
| `/gestao/imprimir`, planilha | sim (sem dinheiro com a comissão desligada) | → `/gestao` / 403 | → `/gestao` / 403 |
| `/agendamentos?profissional=&de=&ate=` | sim | sim | → `/agenda` |
| `/equipe` | sim | sim | → `/agenda` |
| `/recursos` | → `/equipe?regras=1` | → `/equipe` | → `/agenda` |

Só `/gestao` leva a profissional a `/meus-numeros`; `/equipe` segue a regra das telas bloqueadas (`requireTenantFor` → `/agenda`).

`/ajustes/equipe` e `/ajustes/recursos` redirecionam para `/equipe` e `/recursos` preservando a query (passo a passo, push e favoritos antigos).

## Cuidados
- **Página de impressão fora do (app)**: `app/(print)/gestao/imprimir` não herda menu, barra, folhas nem o `AuthGate` do layout (app). A autorização é a mesma (`requireTenant` cobre sem sessão, outro salão e conta suspensa; papel e `seeMoney` na página), mas **não** há o redirecionamento de entrada pendente (`entryPending`): quem não terminou o primeiro acesso consegue abrir a impressão. Tem `loading.tsx` próprio: sem a fronteira de Suspense o `connection()` da página trava o `next build`.
- Nunca aceitar `professionalId` do cliente para a profissional; a gerente passa por `canAs(me, "team.manage")`.
- Mapa do salão soma minutos no turno de início do atendimento; o expediente é somado por profissional.

## Ligações
- **Usa:** team (`commissionsInRange`, `ownerProfessionalOf`, `ownAgendaId`, `canAs`, `canSeeMoney`, `Dot`), hours (`getHours`, horário padrão; `weekdayOf`), clients (`listDueReturns`, retornos de Meus números), settings (`hoursSummary`), salon (`getFeatures`), `lib/dates`.
- **Usado por:** menu (`AppMenu`, `SideNav`), Equipe (`/equipe?p=`), Vagas (link da dica).
- **Tabelas lidas:** `appointments`, `appointment_services`, `services`, `blocks`, `working_hours`, `professionals`, `clients`, `tenant_features`.

## Testes
- Unit: `tests/unit/management-core.test.ts`, `management-period.test.ts`, `management-csv.test.ts`, `management-view.test.tsx`, `my-numbers-view.test.tsx`, `free-heat.test.tsx`, `print-on-mount.test.tsx`, `export-csv.test.ts`, `nav-items.test.ts`, `app-menu.test.tsx`, `side-nav.test.tsx`, `team-access.test.ts`, `team-list-open.test.tsx`, `settings-summary.test.ts`.
- Banco: `tests/db/management.test.ts` (gerente recebe todos os centavos `null`; período sem expediente; `topServices` por id; inativa só com confirmados = R$ 0 para a dona), `tests/db/management-export.test.ts` (dona sem comissão baixa o CSV sem nenhum centavo), `tests/db/agendamentos-profissional.test.ts` ("Ver atendimentos": só dela, intervalo inclusivo, outro salão = null).
- Unit extra: `tests/unit/deposit-agenda-range.test.tsx`, `tests/unit/deposit-list.test.ts` (`rangeFilter`).
- e2e: `tests/e2e/gestao.spec.ts` (dona com 2 profissionais: grupo Gestão no menu com selo Admin em Recursos, Ajustes sem Equipe/Recursos, `/ajustes/equipe` → `/equipe`, "A pagar à equipe" depois de ligar a comissão, folha da profissional; gerente sem R$, `/recursos` → `/agenda`, `/gestao/imprimir` e `/meus-numeros` → `/gestao`, planilha 403; profissional com "Meu trabalho", `/gestao` → `/meus-numeros`, "Você vê só o seu"). Ajudantes compartilhados com `equipe.spec.ts` em `tests/e2e/salao.ts`.

## Fechamento da equipe (segmento 2B)
- A Gestão da dona (comissão ligada) ganha a barra "Fechar <período>" quando o período termina e o cartão do último fechamento (Marcar pago/recebido, Detalhes, Recibo); Meus números ganha a lista Fechamentos da profissional. Detalhes, regras e desvios em [fechamento.md](fechamento.md).
- Meus números com a comissão ligada segue os períodos de fechamento ("Este período" = em aberto, "Anterior" = último fechado, "Sua parte em 1 a 15 dez"); com a comissão desligada continua por mês. `?fechamento=<id>` abre qualquer fechamento dela, mesmo fora dos 12 da lista.
