# Agenda · Painel e gaveta

Parte da ficha [Agenda](../agenda.md).

## Painel no tablet/desktop

- `/agenda` com `PageShell wide`. Celular igual a antes: a página detecta o aparelho (`userAgent().device.type === "mobile"`) e **não monta nem consulta** as caixas do desktop.
- Tablet/desktop (`md`/`lg`): faixa de números (DayHero + `PeriodCards`: semana, mês com % vs. o mesmo período do mês anterior e saldo, confirmações de hoje), `NextClient` (atendendo agora/próxima; em outro dia, a primeira; visitas, última visita, faltas, observação da ficha + do atendimento, Conversa e Remarcar em folha), agenda com abas Dia/Semana (`AgendaTabs`, escolha em localStorage `bubbly:painel-visao`; Semana = `WeekGlance`) e coluna lateral: `MiniMonth` (setas trocam o mês; outro ano via `calendar/actions.calendarYear`; clique leva a `/agenda?d=`), pendências (resumo de `listPendencias`), Para chamar (`DueReturns`), vagas de hoje/amanhã do 1º serviço de Vagas (`freeSlots`) e atalhos (Agendar, Bloquear, Nova cliente, Lançar gasto).
- Dados: `features/dashboard/data.ts` → `loadDashboard` com `cache()` do React (as caixas chamam separado, o banco é lido uma vez por pedido). Regras puras em `dashboard/rules.ts` (testes em `tests/unit/dashboard-rules.test.ts`). Cada caixa tem esqueleto (Suspense) e erro com "Tentar de novo" (`DeskError`).
- Com **meta do mês** definida (ver [financeiro.md](../financeiro.md)), a barra de meta substitui a barra do cartão do mês em `PeriodCards` (`dashboard/data.goal`). Valores respeitam o olhinho (`useValuesHidden`); a Semana mostra só contagem (é componente do servidor).
- `WeekStrip` ganhou `ResizeObserver`: se a largura muda depois de pintar, volta para a semana escolhida.

## Gaveta dos Próximos no celular

Desenho: `docs/superpowers/specs/2026-12-24-proximos-do-dia-design.md`.

- Só celular, só Painel (`/agenda`): `features/dashboard/NextDrawer.tsx`. Lingueta roxa 30×104 px na borda direita com quantos faltam (some o número sem ninguém); toque ou puxar para a esquerda abre um `<dialog>` ("Próximos de hoje" / "Próximos do dia"). Fecha no X, Esc, toque fora ou arrastando para a direita. Topo fixo ("Próximos" e a data); só o corpo rola.
- Duas abas (`role=tablist` "Dia", setas do teclado): o dia aberto e o seguinte ("Hoje · 3" / "Amanhã · 2"; em outro dia "Sáb 26 · 1" / "Dom 27"). Reabrir volta à primeira.
- Cada dia: `DayBar` (faltam N, quando termina, faixa do expediente com os atendimentos e a hora atual), `NextHero` (quanto falta, andamento e "Concluir" em atendimento, situação, visita, faltas, última visita, "já gastou", observação, Conversa/Remarcar/Ficha), `DayTrail` ("Depois" com os livres de 30 min ou mais; "Agendar" chama `openNewAppointment` com dia, hora e profissional) e, sem ninguém, `EmptyDay` (mascote, Agendar e "Ver horários vagos" quando há vaga; fechado diz "Fechado no <dia>"; sem vaga fora de hoje, "Nenhum atendimento").
- Toda ação e todo atendimento fecham a gaveta antes (as folhas ficariam atrás do modal); só o que tem `data-keep-open` não fecha.
- Dados: `dashboard/drawer.loadDrawer` monta dois `DrawerDay` pelo mesmo caminho (próxima, até 20 depois, contagem, linha do dia), com expediente (`getHours`/`getHoursOfEach`) e bloqueios (`listBlocks`) de quem é a agenda. Regras puras em `dashboard/day-line.ts`: falta não ocupa; pausa, bloqueio, férias e evento do Google não são livres; hoje o que passou não é livre, e dia anterior não tem livre.
- Empresa (2+ profissionais ativas, dona ou gerente): chips "Todas · N" + um por profissional com a contagem (`TeamNext.TeamChips`, valem para as duas abas). Em Todas (`TeamAll`): aviso "N atendimentos às HH:MM" (`rules.sameTimeNext`) e um bloco por profissional com gente no dia (a próxima e até 3 depois); tocar na próxima ou no "em X min" abre o chip dela. Grupos: `rules.groupUpcoming` sobre o dia inteiro (sem o filtro). A gaveta abre no filtro do Painel (`key` no `NextDrawer`) e a lingueta conta só o filtro. Login de profissional: sem chips, com a agenda dela.
- Permissões: gerente e login de profissional sem "já gastou" (`spentCents` null); valores seguem o olhinho.
- Tocar num atendimento (ou em "Concluir") abre a folha dele: `appointmentHref` (`dashboard/rules.ts`) monta `/agenda?d=AAAA-MM-DD&appt=<id>` (sem `d` quando é hoje); `PainelPage` repassa `appt` como `openId` ao `DaySchedule`/`AgendaDay`. Se o agendamento não existe mais, `notify.warning` avisa.
- Testes: `tests/unit/{day-line,next-day-parts,next-drawer,dashboard-rules}`, `tests/db/dashboard-next.test.ts`, `tests/db/next-drawer-team.test.ts`, e2e `shell.spec.ts` "lingueta abre os próximos de hoje" e `gaveta-empresa.spec.ts` (iphone-15; com `PRINTS_DIR` grava os prints).
