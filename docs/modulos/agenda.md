# Agenda (agendamentos, calendário, bloqueios, pendências)

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** é o dia a dia da profissional: marcar a cliente (um ou mais serviços, desconto, valor adicional, sinal), ver o dia, a semana e o mês, confirmar, concluir, remarcar ou cancelar, e fechar o que ficou pendente. O app pode avisar a cliente no WhatsApp, mas sempre pergunta antes de avisar uma mudança.


**Finalidade:** o centro do app. A profissional agenda uma cliente (um ou mais serviços, desconto, observação), vê o dia/semana/mês/ano, muda status, remarca, bloqueia horário/pausa e fecha o que passou em Pendências.

## Onde está cada assunto

| Vai mexer em… | Abra |
|---|---|
| passos do agendar, convite, pacote, lista de espera, horário fixo | [agendar](agenda/agendar.md) |
| concluir, editar, remarcar, retorno, produtos usados | [cartão e status](agenda/cartao-e-status.md) |
| pagamento, sinal, reserva, regras de tempo | [pagamento e sinal](agenda/pagamento-e-sinal.md) |
| colunas, seletor, pendências e ganhos por profissional | [agenda por profissional](agenda/por-profissional.md) |
| Painel no tablet/desktop, gaveta dos Próximos | [painel e gaveta](agenda/paineis.md) |

## Regras que não podem quebrar

- Criar, editar e remarcar passam por `lockTenant` + `overlapsBlock`.
- Mudou status ou horário: conferir Google, lembretes (`reminder_sent_at`) e sino.
- Mudou o que a tela do dia mostra: incluir no `version.ts`.

## Arquivos

- `features/appointments/actions.ts`: `createAppointment`, `rescheduleAppointment`, `editAppointmentAction`, `updateStatus(es)`, `loadBookingOptions`, `agendaVersion`.
- `features/appointments/core.ts`: `insertAppointment`, `moveAppointment`, `editAppointment`, `setStatus`, `listDay`, `forecastCents`, `receivedCents`, `serviceLabel`.
- `features/appointments/pricing.ts` (desconto % ou R$, nunca passa do subtotal), `schema.ts` (`STATUSES`), `timeline.ts`/`agenda-grid.ts` (grade fixa 06h–23h, estica se houver atendimento fora; lacunas "Livre"), `version.ts` (impressão digital do dia para `AgendaRefresh`), `pendencias.ts`, `briefing.ts`/`DayHero.tsx` (topo do Painel: Bolha com balão que aparece e some sozinho + rosca de ganhos do dia com olhinho; escolha de ocultar em `finance/hide-values.ts`, localStorage do aparelho), `sync-warning.ts`.
- UI: `AgendaDay`, `DaySchedule`, `WeekStrip`, `MonthPicker`, `AppointmentCard`, `NewAppointmentSheet` + `BookingSteps` (agendar em 4 passos), `BookingOverlay` (Órbita), `EditAppointmentSheet`, `QuickBook` (evento do "Novo" do nav), `CloseAllButton`, `PendenciasBoard`.
- Cancelar no vidro é de **segurar** (`components/ui/BotaoCancelar`, vermelho fraco que enche ao segurar; dois toques também confirmam), com ou sem a caixa de avisar (`AppointmentCard` e `NotifyAsk danger`). Sem o vidro, segue o botão vermelho.
- `features/calendar/*`: casca do Calendário com zoom ano ↔ mês ↔ dia (`motion.ts`, `Pager.tsx`, `nav.ts`), dados por ano (`actions.calendarYear`, `data.ts`).
- `features/calendar/data.ts` (13/11): `loadYearDays` traz atendimentos **e eventos de fora** (`blocks.source` google/icloud, não convertidos) do ano; `buildYearDays` (puro) junta por dia no fuso do estúdio, em ordem de horário: `n` atendimentos, `x` eventos de fora, até 3 pílulas (evento de fora = pílula cinza `data-ext` com ícone Google/iPhone, título cortado em 24 letras). O "+N" conta os dois; o ano (pontinho) só conta atendimento. O layout do Calendário chama `syncExternalCalendars` antes de carregar (limite de 2 min por estúdio; importação em andamento é compartilhada com a tela do dia).
- `features/calendar/MonthStream.tsx`: no mês, rolagem vertical como no iPhone (caixa `.cal-scroll` própria, `overflow-anchor: none`; as siglas dos dias da semana são uma linha só, `WeekdayRow`, na casca, **fora** da rolagem e do carrossel: dentro, com sticky, o iPhone pintava depois do resto), **limitada a 3 meses** (13/11): o anterior, o aberto e o próximo (abrindo pelo Calendário, o aberto é o de hoje); folga no fim para o último mês chegar ao topo. O mês no topo vira `view.month` + URL (replace com atraso de 250ms); setas, deslizar, Hoje, ano ou URL reabrem a lista em volta do novo mês (`streamKey`).
- `features/blocks/*`: bloqueios/pausas. Folha "Bloquear agenda" com três modos: Horário, Dia todo e Vários dias (até 90, `DayRangePicker`). Core: `insertBlock`, `insertDaysBlock`, `listClashes`, `removeBlock`, `listBlocks`, `overlapsBlock`, `lockTenant`. Dia inteiro é **um registro por período** em `blocks`, de 00:00 do primeiro dia a 00:00 do seguinte ao último; `blocks/days.ts` (puro) reconhece o período, recorta por dia e monta os textos. Na linha do dia vira faixa no topo (`DayBlockBanner`), fora da grade. Horário recusa com cliente marcado; só dias inteiros aceitam `force`, sem cancelar nem avisar ninguém.
- Quem já estava marcado num dia bloqueado pode trocar serviço ou duração: sem mudar início nem profissional, `overlapsBlock` recebe `held` e ignora o bloqueio que já cobria (`agenda-grid.withoutHeld` faz o mesmo ao esticar na tela).
- Telas: `app/(app)/agenda`, `app/(app)/calendario`, `app/(app)/pendencias`, `app/(app)/agendamentos`.

## Dados

- `appointments` (status, `starts_at`/`ends_at`, preço/desconto, extra (`extra_cents`/`extra_label`, 0068), `notes`, `google_event_id`, `reminder_sent_at`, `ai_handoff_at`...), `appointment_services` (multi-serviço, valor cheio de cada um), `blocks` (`source` = `app` | `google` | `icloud`; os de fora são só leitura, cinza com ícone de origem; `converted_at` = virou atendimento e não ocupa mais).
- Status: `pending_confirmation`, `confirmed`, `cancelled`, `done`, `no_show`, `reschedule_requested` (cliente pediu para remarcar; horário segue reservado até a dona decidir).

## Ligações

- **Usa:** services (preço/duração), clients, hours (expediente), blocks, google (`syncAppointmentSafe`, `importExternalEvents` ao abrir o dia), messaging (`sendBookingMessage`, conversa), whatsapp (estado).
- **Usado por:** finance (valores), reminders (quem avisar), messaging/inbound (muda status pela resposta), push/notifications (pendências), hours/vagas (ocupado), calendar, shell (status da casca).

## Fluxo de agendar

`createAppointment` valida (zod) → `withTenant` → `insertAppointment` (`lockTenant` serializa agendamento/bloqueio do estúdio; `overlapsBlock` → `SLOT_TAKEN`) → `revalidatePath('/agenda','/calendario')` → sync Google → mensagem de agendamento no WhatsApp (sem link de agenda desde 26/11) → overlay mostra cada etapa só quando o servidor responde. Salão com 2+ profissionais: a folha grava com `teamPricing`, que recusa serviço que quem atende não faz (`VALIDATION serviceIds`) e cobra o preço e o tempo dela; horários livres e conflito usam o mesmo tempo.

## Cuidados

- **Faltou só depois do início** (19/11): `appointments/no-show.ts` (`canMarkNoShow`). `core.setStatus` recusa `no_show` antes de `starts_at` com `NO_SHOW_TOO_EARLY` (vale para `updateStatus` e o lote). No `AppointmentCard` (agenda, Pendências, detalhe, celular e desktop) o botão fica desligado com "Faltou: disponível a partir das HH:MM" e liga sozinho na hora.
- Toda criação/edição/remarcação passa por `lockTenant` + `overlapsBlock`; não pule.
- Fora do expediente (ou salão fechado) **não bloqueia** (13/11): `agenda-grid.conflictReason` só olha sobreposição; `outsideHours` vira aviso (dica do arraste em âmbar, texto no toast, aviso na folha de agendar, que recebe o expediente da semana via `week`).
- **Pausa do expediente (almoço) só avisa** (23/11): `agenda-grid.pauseHit`/`pauseOverlap` (encostar não conta; duração = soma dos serviços). Folha de agendar e de remarcar (`EditAppointmentSheet`, recebe `minutes` e busca `week` em `loadBookingOptions`) mostram o aviso âmbar. No agendar a pausa é só o aviso no "Tudo certo?", sem pergunta à parte; no remarcar com dia ou hora novos a pausa é uma linha da `Conferencia`, e o `PauseConfirm` ("Salvar mesmo assim") só aparece quando muda o serviço sem mudar o horário. No arraste/setas a pausa (`PAUSE_ID`) saiu dos ocupados: a dica fica âmbar "pega a pausa", o resumo antes de salvar ganha a linha da pausa e o toast diz "Pega sua pausa". Vagas e `nextFree` continuam pulando a pausa. Servidor não confere pausa. Agendamento pela IA/cliente não passa por aqui (fora de escopo). Teste: `tests/unit/pause-overlap.test.ts`, `tests/e2e/pausa.spec.ts`.
- Painel (`/agenda`) não tem a fileira Bloquear/Agendar (`DaySchedule actions={false}`); Bloquear fica no Calendário, agendar pelo + da barra ou toque no vazio.
- "Quando?" aberto em hoje sem vaga vai ao próximo dia com vaga, menos quando a pessoa está olhando o dia (Calendário, vaga tocada: `keepDay`).
- Botão "Atualizar" pequeno (`RefreshButton`, 13/11) no `WeekStrip`: no Calendário à direita do título do dia, no Painel à direita do resumo. Chama `refreshAgenda` (força `forceSyncExternalCalendars`, Google + iCloud sem o limite de 2 min; toques em menos de 15 s caem no fluxo normal) e depois `router.refresh()`; ícone gira enquanto carrega, erro em toast com "Tentar de novo".
- Mudou o que a tela do dia mostra? Inclua no `version.ts`, senão o "Atualizar" não aparece em outro aparelho.
- Mudou status/horário: considere Google (sync), lembretes (`reminder_sent_at`) e sino.
- Animação Órbita só aqui; demais ações usam toast.
- Folhas de agendar/editar: Dia e Horário lado a lado (classe `pair`, `h-13` fixo porque o select do iOS ignora min-height); a folha rola (`max-h` + `overflow-y-auto`). Ao fechar o teclado, o `KeyboardWatcher` devolve a página para a rolagem de antes do foco (o iOS deixava a folha com o fim fora da tela).
- Testes: `tests/e2e/retorno.spec.ts`, `tests/db/returns.test.ts`, `tests/unit/returns.test.ts`, `tests/e2e/agenda*.spec.ts`, `agendamento.spec.ts`, `bloqueios.spec.ts`, `pendencias.spec.ts`, `mes.spec.ts`; `tests/db/reschedule.test.ts`; unit `agenda-grid`, `timeline`, `day-version`, `pricing`, `briefing`, `calendar-grid`, `month-picker`.
