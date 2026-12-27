# Agenda · Agenda por profissional

Parte da ficha [Agenda](../agenda.md).

## Pendências por profissional
- `/pendencias` (`PageShell wide`): com 2+ profissionais ativas, dona/gerente vê um bloco por profissional (`pendencias-groups.groupPendencias`, puro) com chips de filtro (`PendenciasBoard`, estado local, sem cookie). Ativa sem pendência mostra "Tudo em dia"; inativa só aparece se ainda tiver pendência. Com 1 profissional ou login de profissional: só a grade.
- Cards de meia largura no `lg`, um por linha no celular; ordem: remarcar, fechar, confirmar, Fora do Google. O mesmo atendimento pode aparecer em dois tipos.
- Só nesta tela o `AppointmentCard` recebe `dateBadge` (dia relativo, hora grande, dd/mm; rosa quando já passou) e `tag` (tipo). "Concluir todos" fica no cabeçalho de cada bloco quando há 2+ para fechar.

## Agenda por profissional

Migration 0074.

- `appointments.professional_id` (NOT NULL), `working_hours` (PK `(professional_id, weekday)`) e `slot_lists` (nome único por profissional) apontam para `professionals`. `blocks.professional_id` pode ser null: bloqueio do salão todo (feriado, eventos importados do Google/iCloud).
- `appointments_no_overlap` agora é por profissional (`professional_id =` + faixa `starts_at`..`blocked_until`, sem cancelados): duas profissionais do mesmo salão atendem no mesmo horário; a mesma não.
- Core recebe `professionalId` (opcional por enquanto): `insertAppointment`, `overlapsBlock(tx, professionalId, ...)`, `insertBlock(..., professionalId | null)`, `listDay/listBlocks(..., professionalId?)`, `getHours/saveHours`, `listSlotLists/saveSlotList`. Bloqueio com `professional_id` null vale para todas. `moveAppointment`, `editAppointment` e `editDetails` conferem o bloqueio da profissional do próprio atendimento.
- Sem `professionalId`, as telas usam a profissional padrão (primeira por `position`, `features/team/professional.ts`).
- Banco: trigger BEFORE INSERT em `appointments`, `working_hours` e `slot_lists` preenche `professional_id` null com a profissional padrão do salão, criando uma (nome da dona ou do salão) se não houver. Função `default_professional_id` é SECURITY DEFINER e recusa salão diferente do ativo em `app.tenant_id`. Não existe em `blocks`.
- Cuidado: Vagas (`computeCustomSlots`) e as caixas do desktop (`Desk*`) ainda leem a profissional padrão/salão todo.

## Seletor de profissional (A7)
- Regra pura em `features/team/agenda-scope.ts` (`agendaScope`, `bookingProfessionalId`, testes em `tests/unit/agenda-scope.test.ts`). Com 1 profissional ativa nada muda na tela nem nas consultas (filtro e escolha ficam vazios; o agendar usa a padrão). Com 2+ (dona/gerente): chips "Todos / por profissional" (`ProfessionalFilter`) acima da agenda no Painel e no Calendário, e passo **Quem vai atender?** no agendar (13/12, ver "Colunas por profissional").
- Os horários livres (`bookingSlots`) e o conflito da duração ajustada (`bookingConflict`) recebem a profissional escolhida e leem a agenda, os bloqueios (os dela e os do salão todo) e o expediente dela. A prévia do WhatsApp preenche `{profissional}`.
- Login de profissional vê e agenda só a própria agenda (sem filtro nem escolha).
- O filtro fica no cookie `agenda_p` (action `setAgendaFilter`), para sobreviver à troca de dia na faixa da semana; `loadAgendaScope` (server) lê cookie + profissionais ativas. `createAppointment` só aceita profissional que está entre as opções do login (campo `professionalId` do form).
- `DaySchedule` recebe `scope` e filtra `listDay`/`listBlocks`/`getHours`; `agendaVersion` usa o mesmo filtro, senão o aviso "a agenda mudou" nunca some.
- Expediente por profissional (B3, 02/12): com 2+ ativas, `withWeeks` (`agenda-scope-server.ts`) põe a semana de cada uma em `choices[].week` (Painel/Calendário via `DaySchedule` e o "Novo" via `loadBookingOptions`). Em "Todas", a grade usa `teamWeek` (do primeiro começo ao último fim; fechado só se todas folgam; pausa só a comum a todas que trabalham no dia) e o aviso "fora do expediente" do arraste e do toast usa `outsideAllHours` (fora só quando fica fora do de todas; `AgendaDay` prop `shifts`). Na folha, pausa e fora do expediente seguem quem atende (`chosenWeek`); trocar a escolha troca o aviso. Filtrada em uma profissional, ou salão de uma só: igual a antes. "Choca com …" (arraste, setas e toque no vazio) e o "Agendar" (`nextFree`) só olham a agenda da mesma profissional: `Occupant.professionalId` (de `listDay`/`listBlocks`); bloqueio do salão todo (sem profissional) e a pausa valem para todas, como no servidor. O atendimento novo usa a profissional já marcada no agendar. Teste: `tests/unit/agenda-team-hours.test.ts` (inclui o salão de uma profissional só, sem mudança).

## Ganhos da dona sem quem aluga
- O dinheiro dos atendimentos de quem aluga (`professionals.bond = 'rent'`) é dela: não entra nos ganhos do dia da dona, na semana, no mês, na meta e no "recebido no mês" da Bolha.
- `listDay` devolve `rentBond` em cada linha (a agenda continua mostrando todos); quem soma passa por `ownerMoneyRows` (`appointments/core.ts`): `dashboard/data.ts` (semana, mês, mês anterior, meta), `dashboard/mascot-facts.ts` e `app/(app)/agenda/page.tsx` (DayHero, só quando o papel não é `professional`). A profissional que aluga soma os dela sem o filtro.
- Fora desta regra, por decisão ainda não tomada: Financeiro e `finance/goal-data.ts` (ticket de apoio da meta) seguem somando todas. Teste: `tests/db/dashboard-rent-money.test.ts`.

## Colunas por profissional
- **Modo equipe:** dona/gerente, "Todas" com 2+ ativas. A partir de 768 px (`useIsWide`) a linha do dia vira uma coluna por profissional (`professionalColumns` em `agenda-grid.ts`; cabeçalho com "N hoje", hachura fora do expediente dela, mínimo 220 px com rolagem lateral e hora fixa; 2 colunas param em 900 px). No celular vira a lista `TeamDayList`: três linhas (início e término; cliente e valor; serviço e duração; status e quem atende) e borda à esquerda por categoria, com prioridade faltou/cancelado > atendido > falta sinal > pendente > confirmado (regra em `appointments/team-category.ts`, teste `team-category.test.ts`). Desativada com atendimento no dia ganha coluna, mas não recebe arraste.
- **Cor:** `features/team/colors.proColor` (salva ou pela posição). Card segue a cor da profissional (só com equipe). Semana e mini-mês mostram uma bolinha por profissional com atendimento (`dayDots`, até 4).
- **Arrastar entre colunas:** uma pergunta só, a `Conferencia`, com "Profissional" antes e depois; pausa e fora do expediente seguem o expediente de quem recebe. `rescheduleAppointment(..., isUndo, professionalId)` só aceita quem o agendar aceitaria e que o login pode mexer; `moveAppointment` confere bloqueio e conflito na agenda da nova.
- **Bloquear:** chips "Estabelecimento todo | cada profissional" (`NewBlockSheet` `choices`/`defaultId` = filtro), no Calendário e nos atalhos do Painel. Profissional logada bloqueia sempre a própria, e o aviso de clientes marcados (`blockClashes`) só lista os dela. O Desfazer da remoção devolve o bloqueio à mesma pessoa (qualquer profissional ativa vale, mesmo que só reste uma).
- **Agendar:** 5 passos (Cliente, Profissional, Serviço, Quando, Conferir). `bookingProfessionalHint` marca "Atende ela" (`suggestProfessional`: mais frequente nos últimos 10 atendimentos não cancelados) e mostra o primeiro horário livre de hoje. Horário tocado numa coluna pula o passo; no "Quando?" a pílula troca de profissional. Pendente (thread Serviços): o passo Serviço ainda lista todos.
- Testes: `tests/unit/agenda-day-team`, `team-day-list`, `week-dots`, `team-colors`, `agenda-grid`, `booking-steps-pro`; `tests/db/move-professional`, `block-professional`, `suggest-professional`; e2e `calendario-colunas.spec.ts`.
