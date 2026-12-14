# Agenda (agendamentos, calendário, bloqueios, pendências)

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** é o dia a dia da profissional: marcar a cliente (um ou mais serviços, desconto, valor adicional, sinal), ver o dia, a semana e o mês, confirmar, concluir, remarcar ou cancelar, e fechar o que ficou pendente. O app pode avisar a cliente no WhatsApp, mas sempre pergunta antes de avisar uma mudança.


**Finalidade:** o centro do app. A profissional agenda uma cliente (um ou mais serviços, desconto, observação), vê o dia/semana/mês/ano, muda status, remarca, bloqueia horário/pausa e fecha o que passou em Pendências.

## Arquivos

- `features/appointments/actions.ts`: `createAppointment`, `rescheduleAppointment`, `editAppointmentAction`, `updateStatus(es)`, `loadBookingOptions`, `agendaVersion`.
- `features/appointments/core.ts`: `insertAppointment`, `moveAppointment`, `editAppointment`, `setStatus`, `listDay`, `forecastCents`, `receivedCents`, `serviceLabel`.
- `features/appointments/pricing.ts` (desconto % ou R$, nunca passa do subtotal), `schema.ts` (`STATUSES`), `timeline.ts`/`agenda-grid.ts` (grade fixa 06h–23h, estica se houver atendimento fora; lacunas "Livre"), `version.ts` (impressão digital do dia para `AgendaRefresh`), `pendencias.ts`, `briefing.ts`/`DayHero.tsx` (topo do Painel: Bolha com balão que aparece e some sozinho + rosca de ganhos do dia com olhinho; escolha de ocultar em `finance/hide-values.ts`, localStorage do aparelho), `sync-warning.ts`.
- UI: `AgendaDay`, `DaySchedule`, `WeekStrip`, `MonthPicker`, `AppointmentCard`, `NewAppointmentSheet` + `BookingSteps` (agendar em 4 passos), `BookingOverlay` (Órbita), `EditAppointmentSheet`, `QuickBook` (evento do "Novo" do nav), `CloseAllButton`.
- `features/calendar/*`: casca do Calendário com zoom ano ↔ mês ↔ dia (`motion.ts`, `Pager.tsx`, `nav.ts`), dados por ano (`actions.calendarYear`, `data.ts`).
- `features/calendar/data.ts` (13/11): `loadYearDays` traz atendimentos **e eventos de fora** (`blocks.source` google/icloud, não convertidos) do ano; `buildYearDays` (puro) junta por dia no fuso do estúdio, em ordem de horário: `n` atendimentos, `x` eventos de fora, até 3 pílulas (evento de fora = pílula cinza `data-ext` com ícone Google/iPhone, título cortado em 24 letras). O "+N" conta os dois; o ano (pontinho) só conta atendimento. O layout do Calendário chama `syncExternalCalendars` antes de carregar (limite de 2 min por estúdio; importação em andamento é compartilhada com a tela do dia).
- `features/calendar/MonthStream.tsx`: no mês, rolagem vertical como no iPhone (caixa `.cal-scroll` própria, dias da semana fixos, `overflow-anchor: none`), **limitada a 3 meses** (13/11): o anterior, o aberto e o próximo (abrindo pelo Calendário, o aberto é o de hoje); folga no fim para o último mês chegar ao topo. O mês no topo vira `view.month` + URL (replace com atraso de 250ms); setas, deslizar, Hoje, ano ou URL reabrem a lista em volta do novo mês (`streamKey`).
- `features/blocks/*`: bloqueios/pausas (o campo **Dia** do "Bloquear horário" usa o `DateField` com calendário, 06/12) (`insertBlock`, `removeBlock`, `listBlocks`, `overlapsBlock`, `lockTenant`).
- Telas: `app/(app)/agenda`, `app/(app)/calendario`, `app/(app)/pendencias`, `app/(app)/agendamentos`.

## Dados

- `appointments` (status, `starts_at`/`ends_at`, preço/desconto, extra (`extra_cents`/`extra_label`, 0068), `notes`, `google_event_id`, `reminder_sent_at`, `ai_handoff_at`...), `appointment_services` (multi-serviço, valor cheio de cada um), `blocks` (`source` = `app` | `google` | `icloud`; os de fora são só leitura, cinza com ícone de origem; `converted_at` = virou atendimento e não ocupa mais).
- Status: `pending_confirmation`, `confirmed`, `cancelled`, `done`, `no_show`, `reschedule_requested` (cliente pediu para remarcar; horário segue reservado até a dona decidir).

## Ligações

- **Usa:** services (preço/duração), clients, hours (expediente), blocks, google (`syncAppointmentSafe`, `importExternalEvents` ao abrir o dia), messaging (`sendBookingMessage`, conversa), whatsapp (estado).
- **Usado por:** finance (valores), reminders (quem avisar), messaging/inbound (muda status pela resposta), push/notifications (pendências), hours/vagas (ocupado), calendar, shell (status da casca).

## Fluxo de agendar

`createAppointment` valida (zod) → `withTenant` → `insertAppointment` (`lockTenant` serializa agendamento/bloqueio do estúdio; `overlapsBlock` → `SLOT_TAKEN`) → `revalidatePath('/agenda','/calendario')` → sync Google → mensagem de agendamento no WhatsApp (sem link de agenda desde 26/11) → overlay mostra cada etapa só quando o servidor responde.

## Convite para a agenda da cliente (16/11)

- 26/11: o link saiu das mensagens de agendamento e de remarcação. Textos já salvos com `{agenda}` perdem a chave (`text.dropAgendaKey`: a linha só com ela some; no meio da frase, só a chave). O gerador do .ics e a rota abaixo continuam no código, sem uso nas mensagens.
- Link: `/api/agenda/convite/<token>.ics` (`calendar-feed/invite-token.ts`): token = ids do estúdio e do agendamento + HMAC do `BETTER_AUTH_SECRET` (12 bytes). Sem nome/telefone; não dá para montar o link de outro agendamento. Inválido, apagado ou 7 dias após o fim: 404 igual.
- ICS (`ics.inviteIcs`, montado em `calendar-feed/invite.ts`): título "Serviço · Estúdio", endereço do estúdio em LOCATION, alarme 2h antes, UID fixo `invite-<id>@bubbly`, SEQUENCE = segundos desde a criação e DTSTAMP/LAST-MODIFIED = agora (sempre a versão mais nova; mesmo UID substitui o evento salvo). Cancelado = `STATUS:CANCELLED`, sem alarme. Remarcou/cancelou: o mesmo link já serve o novo estado (mesmo UID atualiza o evento salvo).

## Retorno ao concluir (16/11)

- `core.setStatus`: virar `done` grava `appointments.return_due_on` (menor `services.return_days` entre os serviços do atendimento, contado do dia no fuso do estúdio; `returns/rules.returnDue`). Qualquer outro status (inclusive Desfazer) limpa `return_due_on` e `return_skipped_at`. Vale para um e para o lote (`updateStatuses`, que devolve `returns` = quantos ganharam data; o toast do "Concluir todos" mostra "N retornos previstos").
- `AppointmentCard` → Concluir → `returns/ReturnPrompt.openReturnPrompt` (folha global no layout, como o `QuickBook`). Ela chama `returns/actions.loadReturnSuggestions` e só abre se há data, sem "Não precisa" e a cliente **não** tem horário futuro; aí some o toast e a folha traz o próprio Desfazer. Sugere até 4 dias perto da data (2 antes a 5 depois, nunca hoje) com 3 horários espalhados (`freeSlots` com a duração dos serviços + maior intervalo, ocupados = agendamentos + bloqueios + Google/iCloud). Tocar no horário abre `openNewAppointment` preenchido (fluxo normal). "Não precisa" = `skipReturn` (`return_skipped_at`).
- (planejado, não está no código) Profissional (plano Empresa; sem `professional_id` na main): quando `appointments.professional_id` existir, passe a profissional do atendimento para os ocupados e o expediente.

## Painel no tablet/desktop (18/11)

- `/agenda` com `PageShell wide`. Celular igual a antes: a página detecta o aparelho (`userAgent().device.type === "mobile"`) e **não monta nem consulta** as caixas do desktop.
- Tablet/desktop (`md`/`lg`): faixa de números (DayHero + `PeriodCards`: semana, mês com % vs. o mesmo período do mês anterior e saldo, confirmações de hoje), `NextClient` (atendendo agora/próxima; em outro dia, a primeira; visitas, última visita, faltas, observação da ficha + do atendimento, Conversa e Remarcar em folha), agenda com abas Dia/Semana (`AgendaTabs`, escolha em localStorage `bubbly:painel-visao`; Semana = `WeekGlance`) e coluna lateral: `MiniMonth` (setas trocam o mês; outro ano via `calendar/actions.calendarYear`; clique leva a `/agenda?d=`), pendências (resumo de `listPendencias`), Para chamar (`DueReturns`), vagas de hoje/amanhã do 1º serviço de Vagas (`freeSlots`) e atalhos (Agendar, Bloquear, Nova cliente, Lançar gasto).
- Dados: `features/dashboard/data.ts` → `loadDashboard` com `cache()` do React (as caixas chamam separado, o banco é lido uma vez por pedido). Regras puras em `dashboard/rules.ts` (testes em `tests/unit/dashboard-rules.test.ts`). Cada caixa tem esqueleto (Suspense) e erro com "Tentar de novo" (`DeskError`).
- Com **meta do mês** definida (ver [financeiro.md](financeiro.md)), a barra de meta substitui a barra do cartão do mês em `PeriodCards` (`dashboard/data.goal`). Valores respeitam o olhinho (`useValuesHidden`); a Semana mostra só contagem (é componente do servidor).
- `WeekStrip` ganhou `ResizeObserver`: se a largura muda depois de pintar, volta para a semana escolhida.

## Gaveta dos Próximos no celular (04/12)

- Só celular, só Painel (`/agenda`) e só quando o dia aberto é hoje: `features/dashboard/NextDrawer.tsx`. Lingueta roxa 30×104 px na borda direita com quantos faltam; toque ou puxar para a esquerda abre um `<dialog>` de vidro com o `NextClient` e "Depois" (até 5: hora, nome, serviço, situação). Desde 04/12 a gaveta tem duas seções: **Depois** (o resto de hoje) e **Dia seguinte** (`dashboard/rules.openOfDay`, abertos de amanhã, até 8; sem ninguém: "Nenhum agendamento amanhã"). Fecha no X, Esc, toque fora ou arrastando para a direita. Some quando não sobra ninguém.
- Dados: `loadNext` (separado de `loadDashboard`, em `dashboard/data.ts`) + regra pura `upcoming()` em `dashboard/rules.ts`: conta pendente/confirmado/pediu remarcar que ainda não acabaram, incluindo quem está em atendimento.
- Testes: `tests/unit/next-drawer.test.tsx`, `tests/unit/dashboard-rules.test.ts`, `tests/db/dashboard-next.test.ts`, e2e `shell.spec.ts` "lingueta abre os próximos de hoje" (iphone-15).
- (planejado, não está no código) Empresa: chips e bloco por profissional vêm na branch `claude/empresa`.
- Tocar num item da gaveta ou no card "Próximo cliente" abre a folha do agendamento (06/12): `appointmentHref` (`dashboard/rules.ts`) monta `/agenda?d=AAAA-MM-DD&appt=<id>` (sem `d` quando é hoje); `PainelPage` repassa `appt` como `openId` ao `DaySchedule`/`AgendaDay`, que abre a folha sozinha. Se o agendamento não existe mais, `notify.warning` avisa. Teste: `appointmentHref` em `dashboard-rules.test.ts`.

## Lista de agendamentos com sinal (23/11)

- Tela `/agendamentos` (menu "Agendamentos", grupo "more"): só visão. Hoje até 60 dias, sem cancelados/faltas (`appointments/agendamentos.listAhead`, reaproveita `pendencias.appointmentRows`).
- Regras puras em `appointments/deposit-list.ts`: `depositGroup` (a partir do `paymentView`: sinal pago, sinal pedido, sem sinal, pago), `summarize`, `inPeriod` (Hoje, 7 dias, Próximos + busca sem acento), `byDay`, `dayHeading`.
- UI `DepositAgenda.tsx`: 4 caixas de resumo que também filtram, período, busca, lista por dia; tocar abre o `AppointmentCard` numa folha (Sinal recebido, Confirmar etc.). `?periodo=` e `?sinal=` (deposit|requested|none|paid) abrem filtrado; a URL acompanha sem recarregar.
- Ações da agenda revalidam `/agendamentos` junto com `/agenda`. Testes: `tests/unit/deposit-list.test.ts`, `tests/e2e/agendamentos.spec.ts`.

## Conclusão automática (24/11)

- `core.autoConcludePast`: aguardando/confirmado cujo fim passou (últimos `AUTO_DONE_LOOKBACK_DAYS` = 7 dias) vira concluído pelo mesmo `setStatus` do botão (baixa do resto com data = fim do atendimento, retorno, pacote). "Pediu para remarcar" fica para a dona. Sem WhatsApp. `for update skip locked` evita conclusão dupla.
- Roda no worker (fila `auto-done`, a cada 5 min, `auto-done-run.runAutoDone`) e ao abrir `/agenda` e `/calendario` (`concludePastOnOpen`, falha não derruba a tela).
- Coluna `appointments.auto_done_at` (migration 0064): cartão mostra "Concluído pelo sistema"; qualquer `setStatus` ou remarcação zera.
- `AppointmentCard` mostra todas as ações sem "Mais" (01/12): Confirmar/Concluir grande; blocos WhatsApp, Editar e Remarcar (texto preto, ícone colorido, classe `.action-tile`); grupo "Se não acontecer" (ou "Trocar status" no concluído) com Faltou e Cancelar. Remarcar um concluído anula a baixa automática e o retorno (`editAppointment`). Teste: `tests/db/auto-done.test.ts`.

## Editar pelo cartão (30/11)

- 30/11 (2ª parte): a folha também troca a **cliente** (`LetterPicker`) e os **serviços** (até 5, "Adicionar serviço"/"Tirar"). Serviços novos: preço e duração de hoje do catálogo (duração volta à soma e dá para ajustar), desconto refeito sobre o subtotal novo, adicional mantido, buffer = maior entre eles, promoção solta. Travas (`identityLock`): pacote trava cliente e serviço (`PACKAGE_LOCKED`); concluído trava só a cliente (`CLIENT_LOCKED_DONE`). Desde 01/12 pagamento não trava: ver "Nada trava" abaixo. Trocar a cliente: zera o estado de mensagens (`SCHEDULE_RESET`, menos em concluído), limpa aviso de remarcação pendente e `notified_starts_at = início`, **sem enviar nada**; o lembrete sai no horário normal. Google é atualizado se término, cliente ou serviços mudaram. 
- **Dia e horário no Editar + pergunta (01/12):** a folha ganhou Dia/Horário (fora de concluído; `editDetails` recebe `startsAt` e `notice`; mudou o início da mesma cliente = `SCHEDULE_RESET` + `noticeFields`, como o Remarcar; conflito = `SLOT_TAKEN` em `time`). O switch saiu: ao salvar uma mudança que a cliente vê (dia/horário, cliente, serviços, total ou duração), com WhatsApp e horário futuro, abre `NotifyAsk` ("Salvar e avisar"/"Salvar sem avisar"/Voltar). Avisar com horário novo da mesma cliente = aviso de remarcação (`notifyReschedule`); senão o resumo `sendBookingMessage`.
- **Avisar a cliente (30/11, histórico):** era o switch "Avisar {nome} no WhatsApp", sempre desligado ao abrir. `editAppointmentDetailsAction({ notify })` chama `sendBookingMessage` (o texto de agendamento de Ajustes > Mensagens, já com serviço/valor/dia novos; `skipped` se SAIR, sem WhatsApp ou horário passado) e o toast diz se saiu, falhou ou não pôde.
- Botão **Editar** no `AppointmentCard` (ao lado de "Mensagem no WhatsApp"; em concluído também) abre `EditDetailsSheet` (vaul, direita no desktop): duração (`DurationStepper`, só o término muda), desconto (Sem / Em % / Em R$; Em R$ com `maskMoney` desde 01/12), valor adicional (`ExtraFields`, com máscara; aparece também em concluído e pago) e observação, com o total novo. Dia/horário também (01/12), com a pergunta do aviso.
- Dados ao abrir: `actions.loadAppointmentDetails` → `core.loadDetails` (sempre do banco). Salvar: `editAppointmentDetailsAction` → `core.editDetails`. Regras puras em `appointments/edit-details.ts`: `priceAfterEdit` (tira desconto/adicional antigos e põe os novos sobre o subtotal = total − adicional + desconto; com pacote o desconto não muda) e `lowerCredit`. **Nada trava (01/12, pedido do usuário):** baixar o valor abaixo do que ela já pagou (pago, concluído ou só sinal) grava `credit_in` no atendimento ("Valor do atendimento baixou") com a diferença: continua pago (só sinal que passou a cobrir o total ganha `paid_at`) e a cliente fica com crédito para usar ou devolver. Trocar a cliente de um atendimento com pagamento: `credit_in` de tudo o que a antiga pagou ("Trocou a cliente do horário", `client_id` da antiga), limpa `paid_at`/`payment_method`, a nova começa sem pagamento. `editDetails(…, opts.refundNow)` já devolve (`refundCredit`, mesma forma de pagamento). Devolve `credited {cents, clientId, refunded}`. Os erros `PRICE_LOCKED_*`/`PRICE_BELOW_PAID`/`CLIENT_LOCKED_PAID` saíram. Subir num atendimento acertado (`raiseEffect`, decisão do usuário 01/12): **concluído** grava a diferença no extrato como "Recebido ao concluir" (sair de concluído anula junto); **pago** limpa `paid_at`/`payment_method` e a diferença fica a receber (selo "Sinal R$ X · falta R$ Y"). `editDetails` devolve `raised`; a folha mostra o aviso, "R$ X a receber"/"+ R$ X entra no caixa" no Total e o toast. Cancelado/faltou não editam.
- Não manda WhatsApp, não muda status nem lembrete. Google só é atualizado se o término mudou (o `sendUpdates=all` mandaria e-mail à cliente com e-mail à toa). Mexer no desconto tira a promoção (a vaga volta). Sinal pedido ≥ total novo é limpo. Duração confere `overlapsBlock` + exclusão (`SLOT_TAKEN`).
- `version.ts` passou a incluir a observação. Testes: `tests/unit/edit-details.test.ts`, `tests/db/edit-details.test.ts`, e2e em `agenda-dia.spec.ts`.

## Cuidados

- **Faltou só depois do início** (19/11): `appointments/no-show.ts` (`canMarkNoShow`). `core.setStatus` recusa `no_show` antes de `starts_at` com `NO_SHOW_TOO_EARLY` (vale para `updateStatus` e o lote). No `AppointmentCard` (agenda, Pendências, detalhe, celular e desktop) o botão fica desligado com "Faltou: disponível a partir das HH:MM" e liga sozinho na hora.
- Toda criação/edição/remarcação passa por `lockTenant` + `overlapsBlock`; não pule.
- Fora do expediente (ou salão fechado) **não bloqueia** (13/11): `agenda-grid.conflictReason` só olha sobreposição; `outsideHours` vira aviso (dica do arraste em âmbar, texto no toast, aviso na folha de agendar, que recebe o expediente da semana via `week`).
- **Pausa do expediente (almoço) só avisa** (23/11): `agenda-grid.pauseHit`/`pauseOverlap` (encostar não conta; duração = soma dos serviços). Folha de agendar e de remarcar (`EditAppointmentSheet`, recebe `minutes` e busca `week` em `loadBookingOptions`) mostram o aviso âmbar e, ao salvar, `PauseConfirm` ("Agendar/Salvar mesmo assim" ou "Escolher outro horário"). No arraste/setas a pausa (`PAUSE_ID`) saiu dos ocupados: a dica fica âmbar "pega a pausa" e o toast diz "Pega sua pausa". Vagas e `nextFree` continuam pulando a pausa. Servidor não confere pausa. Agendamento pela IA/cliente não passa por aqui (fora de escopo). Teste: `tests/unit/pause-overlap.test.ts`, `tests/e2e/pausa.spec.ts`.
- Painel (`/agenda`) não tem a fileira Bloquear/Agendar (`DaySchedule actions={false}`); Bloquear fica no Calendário, agendar pelo + da barra ou toque no vazio.
- Botão "Atualizar" pequeno (`RefreshButton`, 13/11) no `WeekStrip`: no Calendário à direita do título do dia, no Painel à direita do resumo. Chama `refreshAgenda` (força `forceSyncExternalCalendars`, Google + iCloud sem o limite de 2 min; toques em menos de 15 s caem no fluxo normal) e depois `router.refresh()`; ícone gira enquanto carrega, erro em toast com "Tentar de novo".
- Mudou o que a tela do dia mostra? Inclua no `version.ts`, senão o "Atualizar" não aparece em outro aparelho.
- Mudou status/horário: considere Google (sync), lembretes (`reminder_sent_at`) e sino.
- Animação Órbita só aqui; demais ações usam toast.
- Folhas de agendar/editar: Dia e Horário lado a lado (classe `pair`, `h-13` fixo porque o select do iOS ignora min-height); a folha rola (`max-h` + `overflow-y-auto`). Ao fechar o teclado, o `KeyboardWatcher` devolve a página para a rolagem de antes do foco (o iOS deixava a folha com o fim fora da tela).
- Testes: `tests/e2e/retorno.spec.ts`, `tests/db/returns.test.ts`, `tests/unit/returns.test.ts`, `tests/e2e/agenda*.spec.ts`, `agendamento.spec.ts`, `bloqueios.spec.ts`, `pendencias.spec.ts`, `mes.spec.ts`; `tests/db/reschedule.test.ts`; unit `agenda-grid`, `timeline`, `day-version`, `pricing`, `briefing`, `calendar-grid`, `month-picker`.

## Pendências no desktop (18/11)
- `/pendencias` com `PageShell wide` (loading também). No `lg` as seções viram colunas de quadro (`auto-fit, minmax(300px)`) com fundo suave e contador no título. Celular igual.

## Pagamento da cliente (19/11)
- Manual, sem gateway. `appointments.paid_at` (quando a dona marcou; antes de `starts_at` = "Pago adiantado") e `payment_method` opcional (`pix` | `dinheiro` | `cartao`, só com `paid_at`; migration 0048).
- Regras puras em `appointments/payment.ts` (`paymentState`, `paymentView`, `parsePayment`). Sem marcação: concluído = "Pago no atendimento"; em aberto = "A pagar".
- Marcar: na folha de agendar (`PaymentFields form`, campos `paid`/`paymentMethod`) ou depois pelo selo do `AppointmentCard` → `PaymentSheet` → `actions.updatePayment` → `core.setPayment` (não mexe em status nem valor; cancelado não aceita marcação nova). Toast com Desfazer.
- `listDay` e `pendencias` trazem `paidAt`/`paymentMethod`; `version.ts` inclui o pago.
- Testes: `tests/unit/payment.test.ts`, `tests/db/payment.test.ts`, `tests/e2e/pagamento.spec.ts`.
- 19/11 (carteira): marcar/desmarcar pago e agendar já pago também gravam no extrato `client_ledger` (ver [carteira.md](carteira.md)).
- 19/11 (carteira PR 2): estado `deposit` (sinal), `paidCents` em `listDay`/`pendencias`/`version.ts`; concluir grava o resto no extrato e sair de concluído anula. Ver [carteira.md](carteira.md).
- 19/11 (carteira PR 3): `setStatus` acerta a carteira ao cancelar/faltar (crédito ou sinal retido) e devolve `wallet`; `insertAppointment` usa o crédito da cliente sozinho. Ver [carteira.md](carteira.md).
- 19/11 (carteira PR 4): agendar com pacote usa a sessão sozinho; o serviço entra pelo valor da sessão (`appointments.client_package_id`). Ver [carteira.md](carteira.md).

## Pagamento no card do dia (04/12)
- Só o card da grade do dia (`AgendaDay`, `.ag-ev`). Regra pura `appointments/card-payment.ts` (`cardPayment(view, priceCents, status)`), a partir do `PaymentView` que já chega; `AgendaAppointment` ganhou `priceCents` (preenchido em `DaySchedule`).
- Pago (`advance`, `paid`, `on_service`) → selo verde `.ag-pay[data-pay="paid"]` "✓ R$ 80,00"; sinal → `.ag-pay[data-pay="deposit"]` "R$ 30,00 de 80". Com 45 min+ a linha `.sub` troca data e duração por "**Pago** · Pix" ou "**Sinal pago** · falta R$ 50,00". `aria-label` ganha ", pago com Pix" ou ", sinal de R$ X pago, falta R$ Y".
- Sem selo (preço simples como antes): a pagar, sinal pedido, serviço de R$ 0 e status faltou/cancelado (o sinal vira retido ou crédito, ver [carteira.md](carteira.md)).
- Testes: `tests/unit/card-payment.test.ts`, e2e `tests/e2e/pagamento.spec.ts`.

## Agendar em 4 passos (23/11)

- `BookingSteps` (dentro de `NewAppointmentSheet`, mesma Órbita e mesmo `createAppointment`, campos do form iguais): **Para quem?** (busca 16px, recentes de `bookingExtras.recentClientIds`, lista por letra com índice; tocou, avança) → **Qual serviço?** (cartões, até 5, total e duração no rodapé; com 1 serviço só, avança; se a cliente tem pacote ativo para o serviço, o cartão mostra "Pacote ativo · nome · N sessões", 07/12) → **Quando?** (faixa de 14 dias + "Outro dia"; horários livres de `bookingSlots(date, serviceIds)` = `freeSlots` com soma das durações + maior intervalo, grade de 15 min; "Outro horário" abre o seletor livre com aviso de fora do expediente/pausa) → **Tudo certo?** (resumo editável, total grande; Desconto, Sinal (Sem/Pedir à cliente/Já recebi), Já pagou tudo, Observação e prévia do WhatsApp = `bookingText`, cada um num diálogo; promoção com interruptor; `PauseConfirm` no rodapé).
- **Duração ajustável no Tudo certo?** (prancha D1, 29/11): `DurationStepper` (− / + de 15 em 15 min, 15 min a 8h, `duration.ts`) começa na soma do catálogo e mostra "Voltar ao padrão" quando muda; o Quando vira `Ter, 2/12 · 14:00–15:30`. Só muda o término: o valor do serviço não muda. Vai no form como `durationMin` (vazio = catálogo) e `insertAppointment` grava em `ends_at` (sem coluna nova; `appointment_services.duration_min` continua a do catálogo). Os horários livres do Quando? usam a duração corrente (`bookingSlots(date, ids, durationMin)`). Com a duração mudada, `bookingConflict` confere o próximo atendimento/bloqueio (mesma regra do servidor: com o intervalo; terminar quando o próximo começa não é conflito; ignora o evento que está virando agendamento) e mostra aviso âmbar com Agendar desabilitado. Trocar os serviços volta ao padrão. Remarcar mantém a duração gravada (`editAppointment` usa `ends_at − starts_at`).
- **Valor adicional** (D1, migration `0068_appointment_extra`): no Tudo certo?, `OptionButton` "+ Valor adicional" (preenchido: "Valor adicional" e a pílula, o mesmo peso do Desconto) abre `ExtraSheet` (padrão da `DiscountSheet`; `ExtraFields` usa a máscara de reais `maskMoney` (enche pela direita, milhar com ponto, `inputMode="numeric"`; desde 01/12, vale também no Editar; `parseExtraCents`/`stripThousands` aceitam "1.234,56"), `aria-label` "Valor adicional em reais"; Aplicar desabilitado com vazio/zero; "Remover valor adicional"). No resumo (mobile e desktop) a ordem é Serviço → Valor adicional → Desconto → Trocar serviços → Total. Form: `extraValue`/`extraLabel`. `insertAppointment` grava `extra_cents`/`extra_label` e `price_cents` = serviço − desconto (só sobre os serviços) ± pacote + extra, então Financeiro, listas, export e WhatsApp já somam o extra. Card do dia mostra "Valor adicional: Hidratação + R$ 20,00" e o histórico da cliente ganha a tag. Trocar o serviço no editar mantém o extra somado. Na pizza do Financeiro o extra é dividido entre os serviços na proporção (`splitTotal`).
- Sem serviço que dê para agendar (25/11): a folha mostra o aviso com o botão **Criar serviço**, que abre o `services/ServiceForm` dentro da própria folha (sem sair do agendar; cliente/dia/horário pré-escolhidos continuam). Ao salvar, `loadBookingOptions` recarrega os serviços e a folha vira o agendar. Vale para o "Novo" do nav (`QuickBook`, Vagas, Clientes) e para a Agenda (`AgendaDay`). Sem cliente continua só o aviso.
- Pula o que veio escolhido: cliente (ficha), serviços (Vagas/retorno), horário tocado (`timeTapped`). O horário do botão Agendar da agenda é só sugestão (`timeTapped=false`): o "Quando?" aparece com ele marcado. Erro do servidor volta ao passo do campo (`SLOT_TAKEN` → Quando?).
- Desktop/tablet: painel de 720 px com a coluna "Resumo" sempre à vista. Passo novo desliza (`.bk-step`, sem animação com movimento reduzido) e recebe o foco.
- Testes: `tests/e2e/agendar.ts` (`preencheAgendar`) usado pelos specs que agendam; `agendamento.spec.ts` cobre os passos, horários livres e o diálogo de desconto.

## Aviso de remarcação no WhatsApp (23/11)
- `core.moveAppointment`/`editAppointment` devolvem `{ moved }` e recebem `notice` (`now` folha Remarcar, `later` arraste, `skip` a dona desligou o switch "Avisar ... no WhatsApp" só desta vez). Horário mudou: grava `appointments.reschedule_notice_at` (pendente; arraste = agora + 8 s, `NOTICE_UNDO_MS`) e `notified_starts_at = coalesce(notified_starts_at, horário antigo)` (o horário que a cliente conhece). Migration 0056.
- Envio: `messaging/reschedule-send.sendRescheduleNotice` (claim atômico do pendente; igual ao conhecido = `unchanged`). Folha Remarcar e arraste mandam na hora (`editAppointmentAction`/`rescheduleAppointment` devolvem `notice`); o worker (`send-reminders`) só refaz o que falhou (`retry`).
- **Perguntar antes de avisar (01/12):** sem switch/checkbox. Cancelar, Remarcar e arraste/setas abrem `NotifyAsk` ("Avisar ... no WhatsApp?") só quando há o que avisar (cliente com WhatsApp, horário futuro e, no remarcar, dia/horário mudou). Padrão = **não avisa**: `editAppointmentAction` e `rescheduleAppointment` só usam `now` com `notify: true`, senão `skip`; `updateStatus` já era `false`. Cancelar: "Cancelar e avisar" / "Cancelar sem avisar" / Voltar. Remarcar: Salvar → "Salvar e avisar" / "Salvar sem avisar" / Voltar. Arraste: folha "Ana foi para 10:30" com Avisar / Não avisar / Desfazer (fechar = desfazer, nada salvo); o Desfazer do toast pergunta de novo se a cliente já foi avisada. `later` e `flushRescheduleNotice` saíram do fluxo da tela (o `core` ainda aceita `later`).
- Toast do resultado: `messaging/reschedule-result.rescheduleNoticeToast` (enviado, WhatsApp desconectado, número sem WhatsApp, tenta de novo, cliente pediu SAIR; cala em não mudou/desligado/sem WhatsApp). Remarcar nunca falha por causa do aviso.
- Testes: `tests/db/reschedule-notice.test.ts`, `tests/unit/reschedule-text.test.ts`, e2e em `agenda-dia.spec.ts` e `ajustes.spec.ts`.

## Evento de fora virando agendamento: "Avisar a cliente?" (02/12)
- "Transformar em agendamento" (evento do Google/iPhone) passa `fromBlockId` para `createAppointment`. No "Agendar", o `BookingSteps` pergunta **"Avisar {nome} agora?"** (`NotifyAsk` com `preferNo`: **Não avisar** em destaque e primeiro, Avisar agora, Voltar). Motivo: o horário já estava combinado com a cliente; mandar a confirmação de novo é mensagem indevida.
- Só pergunta quando algo sairia: `bookingExtras().message.sends` (instância do WhatsApp + mensagem de agendamento ativa), cliente com telefone, dia de hoje em diante e sem "Pedir sinal". Com sinal pedido a mensagem sempre vai (leva valor e Pix).
- Não avisar = form `notifyClient=0` → `sendBookingMessage(..., { onlyDeposit: true })` devolve `skipped` (sem retry). O 1º aviso (1, 2, 3) sai pelo worker no horário de sempre.
- Testes: `tests/db/booking-first-reminder.test.ts` (não avisar; não avisar com sinal), e2e `eventos-externos.spec.ts`.

## Reserva aguardando pagamento (04/12)
- **"Reservado" é derivado, sem status novo:** `reservation.isReserved` = `pending_confirmation` + `deposit_requested_cents` + pago < pedido + horário futuro. Rótulo único em `status-label.statusLabel` (só serve a reserva; cartão `LABEL`, grade `CONFIRM_CHIP` e lista `STATUS_LABEL` ainda são tabelas próprias).
- **Grade do dia / cartão / lista:** chip âmbar "Reservado" (ampulheta). Passo "Quando?" do agendar mostra o chip nos horários que só não cabem por causa de **uma** reserva: `bookingSlots` devolve `reserved: [{ time, appointmentId }]` (`reserved-slots.ts`).
- **Trocar a reserva por outro agendamento:** `ReservedAsk` (dados de `actions.reservedInfo`: primeiro nome, serviço, faixa, valor que falta, vencimento do link ou "link sai dia X"; `reserved-facts.ts`) → **Manter a reserva** (principal) ou **Cancelar reserva e agendar** → "Avisar {nome} no WhatsApp?" (`NotifyAsk`: Cancelar e avisar / Cancelar sem avisar / Voltar).
- **Mesma transação:** `core.claimReservedSlot` (`createAppointment`, `moveAppointment`, `editAppointment`) trava o estúdio, confere que a reserva ainda é reserva (se pagou no meio: `RESERVATION_PAID` "{nome} acabou de pagar. O horário continua com ela."), cancela com `setStatus` (pago vira crédito; aviso pelo worker em ~15 s) e só então grava/move. Falhou = nada é cancelado. Campos do form: `replaceReservedId` + `replaceNotify`.
- Remarcar (folha), Editar, "Outro horário" e arraste: o servidor devolve `SLOT_RESERVED` com o id quando o único conflito é uma reserva; a tela abre o mesmo `ReservedAsk` e repete com `replaceReservedId`. Confirmado, sem pedido ou já pago continua `SLOT_TAKEN`.
- **Cuidados:** `createdBy` fica null em move/edit com troca (buraco de auditoria conhecido); o servidor não libera a reserva sozinho quando não pagam (decisão: a dona decide).
- Testes: `tests/db/reserved-slots.test.ts`, `reserved-replace.test.ts`, unit `reservation`, `reserved-slots`, `reserved-facts`, `appointment-status-label`; e2e `reserva.spec.ts`.

## Link agendado no cartão (04/12)
- `payments/ui/ScheduledLinkRow` no cartão: "Link sai qua, 9/12 às 9:00" com **Mandar agora** e **Mudar dia** (ações em `payments/scheduled-link.ts`; hoje busca por cartão ao montar). Mandar agora, "Mandar novo link" e "Cobrar sinal" limpam o agendamento.
- Remarcar para um dia em que a data do link já não é véspera limpa o envio agendado e o toast avisa. Ver `lembretes.md` e `carteira.md` para worker e regras.

## Regras de tempo e pagamento (06/12)
- **Concluir e faltar só a partir do início:** `appointments/no-show.ts` (`canConclude`, `canMarkNoShow`). `core.setStatus` recusa com `DONE_TOO_EARLY` / `NO_SHOW_TOO_EARLY` (a trava de verdade; vale para `updateStatus`, lote e conclusão automática). O `AppointmentCard` escolhe o botão principal em `main-action.ts`: horário confirmado futuro não oferece "Concluir".
- **Selo "Pago no atendimento"** (`paymentState`) só em concluído que já começou. Concluído de horário futuro (legado, por engano) mostra o estado real e o cartão oferece **"Reabrir horário"**, que volta o status e anula a baixa automática.
- **Remarcar concluído:** `moveAppointment` (cartão e arraste) recusa concluído (`NOT_ALLOWED`); só `editAppointment` ("Editar") remarca concluído, e aí volta a `pending_confirmation`, zera `auto_done_at` e anula a baixa automática ("Saiu de concluído").
- **Sinal no Pix próprio:** o quadro do Mercado Pago (`onlineChargeAction`) só aparece com `deposit_mode = mercadopago` (ou cobrança já paga, que fica no histórico). No Pix próprio o caminho é "Cobrar sinal" em Mensagens. "Mandar novo link" devolve `PAY_LINK_OFF` (Pix próprio) ou `PAY_LINK_CLOSED` (horário fechado) em vez de erro genérico; trocar o modo para Pix cancela as cobranças abertas (`accounts.cancelOpenCharges`). Concluído/cancelado/faltou não mostra botão de novo link.
- **Matriz de cenários** (`tests/db/agenda-scenarios.test.ts`, o número é o do teste):
  1. futuro confirmado + Concluir → `DONE_TOO_EARLY`, segue confirmado.
  2. futuro + Faltou → `NO_SHOW_TOO_EARLY`.
  3. passado confirmado + Concluir → ok, selo `on_service`.
  4. passado concluído pelo sistema → `auto_done_at` preenchido, `on_service`.
  5. futuro com sinal pedido, nada pago → `deposit_requested`.
  6. futuro com sinal pago → `deposit` (pagamento parcial do pedido segue `deposit_requested`).
  7. MP sinal vencido → quadro `expired`, horário segue confirmado.
  8. MP sinal pago → `paid`, horário confirmado.
  9. Pix próprio com cobrança antiga aberta → sem quadro.
  10. remarcar concluído para o futuro → `pending_confirmation`, baixa anulada, selo "A pagar".
  11. cancelar futuro com sinal pago → `cancelled`; com mais de 24 h o sinal vira crédito, nada retido (política padrão, `cancelOutcome`).
  12. faltou após a hora com sinal pago → `no_show`; a política padrão retém o sinal sugerido (30%, R$ 24 de R$ 80) e o resto vira crédito.
- Testes: `tests/unit/conclude-rule.test.ts`, `main-action.test.ts`, `payment-future-done.test.ts`, `online-deposit-view.test.tsx`; `tests/db/conclude-guard.test.ts`, `deposit-pix-mode.test.ts`, `agenda-scenarios.test.ts`.

## Remarcar pelo cartão (06/12)
- RescheduleOptions (cartão do pedido "quer remarcar"): o horário tocado fica **Selecionado** (borda roxa 2 px, check e selo; ria-pressed), o selo "Livre no pedido" cede lugar. Em erro (ex.: SLOT_TAKEN) mostra o aviso, limpa a seleção e recarrega a lista; toque duplo = 1 chamada (useRef).
- Guardas no servidor: moveAppointment só mexe em pendente/confirmado/pediu remarcar (NOT_ALLOWED nos demais) e confere bloqueio até endsAt + bufferMin; 
escheduleAppointment recusa (VALIDATION, 	ime) atendimento futuro indo para antes de agora - 2 min (
eschedule-rules.ts; quem já passou e o Desfazer seguem livres); ao mudar o início, clampOpenDepositCharge (payments/charges.ts) leva o expiresAt das cobranças abertas de sinal para min(expiresAt, novo início - 2 h).
- 4 caminhos que remarcam: cartão e arraste (
escheduleAppointment > moveAppointment), Editar (editAppointmentAction > editAppointment), pedido da cliente pelo WhatsApp (só muda status e preferência; aviso por 
eschedule-send).
- Sem migration. Testes: 	ests/unit/reschedule-rules.test.ts, 	ests/unit/reschedule-options-ui.test.tsx, 	ests/db/reschedule.test.ts (banco local de teste).

## Presente de aniversário no agendamento (07/12, onda 1, Task 4)

- `insertAppointment` aplica o presente **por último**: só com `useBirthdayGift` (interruptor da folha de agendar) e **se nada mais baixou o preço**: sem promoção aplicada, sem sessão de pacote, sem desconto digitado. Pega o presente livre da cliente que vale no **dia do atendimento** (`valid_until >= date`), com `SELECT ... FOR UPDATE` dentro do `lockTenant` (`pickBirthdayGift(..., lock)`), grava o desconto em R$ (`discount_kind = 'brl'`, `giftOffCents` sobre o total dos serviços, sem o extra), `appointments.birthday_gift_id` e liga o presente ao horário (`claimGift`). Retorno ganha `birthdayGift: { pct, offCents } | null`.
- **Cancelar ou faltar devolve** o presente (`setStatus` > `syncGiftWithStatus`: `birthday_gifts.appointment_id` volta a null); o horário guarda `birthday_gift_id` e o desconto. **Desfazer** pega o presente de volta só se ainda estiver livre; se já foi para outro horário, nada é tirado de lá (o horário antigo fica com o desconto gravado, sem o presente).
- Folha de agendar (`BookingSteps`): ao escolher a cliente, `birthday-actions.loadBirthdayGift` traz o presente livre; o selo "Presente de aniversário · 15%" com interruptor "Usar o presente" aparece no passo "Tudo certo?" quando a data cabe na validade e não há promoção ligada, pacote ou desconto digitado; a conta do total é a mesma do servidor.
- Sem presente, nada muda para as outras telas. Migration `0111`. Ver [clientes.md](clientes.md).

## Concluir com produtos usados (07/12)
- No cartão em aberto, além do **Concluir** de um toque, há **Concluir com produtos usados**: folha com a receita do serviço já marcada, quantidade 1–99 e busca para somar outro produto; grava o uso do salão e baixa o estoque (`features/consumption/conclude.ts`). Reabrir ou cancelar um horário concluído devolve a baixa (`setStatus` → `undoConsumption`). Detalhes em `produtos.md`.

## Pacote à venda no passo "Qual serviço?" (09/12)
- (10/12, substitui a folha de venda do selo) Com cliente escolhida, o serviço coberto por um pacote à venda mostra o selo "Pacote à venda" (`BookingSteps`, `wallet/offer-pick.ts`). Tocar **marca** o pacote ("Levar o pacote", `aria-pressed`) e o serviço junto; tocar de novo desmarca; tirar todos os serviços que ele cobre tira o pacote (`saleId` no `BookingSteps`, `sale` derivado). O `SellPackageSheet` segue só na ficha, nos Planos e no "Oferecer pacote" do Conferir. Pacote marcado entra como sessão 1 (`sessionValue`, mesma conta de `totalWithSession`), tira o pacote que a cliente já tinha, a promoção e o presente; total do passo = preço do pacote + demais serviços.
- Conferir: linhas "sessão 1 de N", "Pacote X · N sessões" e o campo **Pagamento do pacote** (`PackagePaySheet`, regras puras em `appointments/package-pay.ts`): tudo agora (Mandar link / Já recebi), agendar um dia, ou sinal + restante (restante com link agendado ou a receber). Padrão: tudo agora por link só se o payout real for Mercado Pago (`usePayoutState` no BookingSteps, uma busca para o Conferir e a folha) e o cliente tiver WhatsApp (`canLink`); carregando, falhou ou Pix = sem link, já recebido no Pix (`PayoutStatusLine`: skeleton ou "Não deu para conferir por onde recebe."). Desconto digitado com pacote escolhido vale sobre o preço do pacote (`packageDiscount`; não vai `discountKind/Value`; 100% = "Desconto maior que o pacote"). Marcar/desmarcar o pacote limpa o Sinal que passa do novo `owedCents`. `PayoutChip` mostra "Recebe pelo Mercado Pago" ou "Recebe na sua chave Pix". O plano vai no campo `packageSale` (JSON, `PackageSalePlan`); o Sinal da linha de baixo passa a valer só sobre o que falta pagar sem o pacote. Toasts (`packageToast`): link enviado/agendado, pago, ou aviso de que dá para reenviar pela ficha. `OptionSheet`/`chip`/`MethodChips` moram em `appointments/booking-ui.tsx`.
- (10/12) Cartão do horário com sessão de pacote: o selo "Pelo pacote" mostra "· R$ X a receber" quando o pacote tem restante (`sessionUseSql` traz `due`); as ações de receber/mandar link ficam no selo do pacote na ficha e em Planos ([carteira.md](carteira.md), "Pacote como serviço no agendar"). O passo Qual serviço? marca o pacote e o Conferir tem o campo Pagamento do pacote (linhas acima).

## Agendar pela lista de espera (08/12, onda 2, Task 5)
- O "Agendar" do aviso da lista (sino) abre o agendar já preenchido e leva `waitlistEntryId`: `QuickBook` → `NewAppointmentSheet` → `BookingSteps` (input oculto) → `createAppointment` (zod uuid) → `BookingInput.waitlistEntryId` → `insertAppointment`.
- Dentro da transação da gravação, `markBooked` (`features/waitlist/core.ts`) deixa a entrada `booked` com `appointment_id`. Conflito (`appointments_no_overlap`, `SLOT_TAKEN`) desfaz tudo e a entrada continua `waiting`. Entrada de outro estúdio (RLS) ou que não está `waiting` é ignorada, sem quebrar o agendamento.
- Se a dona trocar a **cliente** na folha, a entrada de quem pediu continua na fila (`markBooked` exige a mesma cliente); trocar só o serviço ainda tira a entrada (ela agendou pelo aviso). Testes: `tests/db/waitlist-book.test.ts`, e2e `tests/e2e/lista-espera.spec.ts`.

## Horário fixo (13/12, migration 0136)

Regras 1 a 7, venda e robô em [carteira.md](carteira.md), "Horário fixo". O que toca a agenda:
- **Tabelas:** `appointments.fixed_slot_id` e `fixed_date` (data da série que o horário cumpre; remarcar só este muda `starts_at`, não `fixed_date`). Regra em `fixed_slots`; datas não marcadas em `fixed_slot_misses`.
- **Robô:** fila `fixed-slots`, 00:20 BRT, marca as próximas 4 semanas pelo mesmo `insertAppointment` (trava, pacote, conflito, bloqueio) e sincroniza o Google Agenda depois do commit. Mudou o worker: Redeploy de web e worker.
- **Telas:** `listDay` traz a série ativa; a linha do dia mostra "↻ fixo" e o cartão traz `FixedActions` (Mudar o horário fixo, vale para os próximos; Encerrar horário fixo).
- **Regras da série:** bloqueio, fora do expediente ou ocupado não marca e avisa uma vez; sem sinal; cancelar um dia não o recria; encerrar pergunta se cancela os futuros (padrão sim).
