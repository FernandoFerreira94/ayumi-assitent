# Ligações entre módulos

Leia quando a mudança cruza módulos, muda assinatura usada por outra feature ou mexe no worker. Tabela de módulos: [README.md](README.md).

## Matriz de ligações (imports entre features)

Gerada por varredura dos imports de `@/features/*` (`api` = rotas em `app/api`). "Usa" = depende de; "Usado por" = quem quebra se a assinatura mudar (telas não entram). "Tabelas" = o que a feature importa do `schema.ts`.

| Feature | Usa | Usado por | Tabelas |
| --- | --- | --- | --- |
| admin | billing, chamados, messaging, owner-notices, payments, push, support | api, billing, chamados, launch, messaging, owner-notices, suporte-ia, support, worker | billing_courtesy_grants, billing_subscriptions, tenants |
| agenda-ia | ai, billing, bolha, messaging, public-booking, team | admin, settings | ai_agent_config, ai_agent_levels, ai_conversations, ai_guest_messages, ai_runs, ai_usage, platform_ai_agent, tenants |
| ai | — | agenda-ia, suporte-ia | — |
| appointment-history | notifications, push, reminders, team, waitlist | appointments, notifications, recent-actions, worker | appointment_events, appointments, clients, professionals, tenants |
| ajuda-acoes | native | — (só o layout do app) | — |
| appointments | appointment-history, blocks, calendar, calendar-feed, clients, conferencia, consumption, fichas, finance, fixed-slots, google, hours, management, messaging, owner-notices, payments, reminders, reschedule-offers, returns, services, team, waitlist, wallet, whatsapp | atalhos, blocks, calendar, calendar-feed, clients, conferencia, consumption, dashboard, deposit-proofs, finance, fixed-slots, google, hours, messaging, notifications, payments, public-booking, push, recent-actions, reminders, reschedule-offers, returns, salon, search, services, shell, siri, team, waitlist, wallet, worker | appointment_services, appointments, client_ledger, clients, fixed_slots, messages, payments_online, professionals, reschedule_offers, services, tenants |
| atalhos | appointments, team | api, siri, widget | api_tokens |
| auth | welcome | welcome | — |
| billing | admin, google, messaging, payments, push, salon, suporte-ia, team | admin, api, settings, shell, team, whatsapp, worker | billing_courtesy_grants, billing_events, billing_payments, billing_receiver, billing_subscriptions, professionals, tenants |
| blocks | appointments, calendar-feed, google, team | appointments, conferencia, consumption, dashboard, fixed-slots, hours, products, public-booking, recent-actions, returns, services, siri, waitlist, wallet | appointments, blocks |
| bolha | messaging, suporte-ia | api, chamados, retention, suporte-ia | — |
| broadcasts | messaging, team | reminders | appointments, broadcast_recipients, broadcasts, clients, messages, professionals, tenants |
| calendar | appointments, hours, team | appointments, dashboard | blocks |
| calendar-feed | appointments, install, salon, team | api, appointments, blocks, google, payments, settings, team | appointments, blocks, clients, icloud_calendars, professionals, services, tenants |
| chamados | admin, bolha, google, messaging, notifications, push, reminders, suporte-ia, support, team | admin, settings, suporte-ia, support, worker | — |
| comandos-dono | admin, ai, billing, bolha, messaging, suporte-ia, support | admin, api, billing, retention | platform_leads, tenants |
| clients | appointments, fichas, fixed-slots, messaging, native, returns, salon, services, team, waitlist, wallet, whatsapp | api, appointments, contacts, dashboard, fixed-slots, management, messaging, native, owner-notices, wallet, worker | appointments, birthday_gifts, birthday_sends, client_ledger, client_packages, client_profile_links, clients, deposit_proofs, messages, professionals, profile_link_attempts, promotions, services, tenants, unclear_replies |
| conferencia | appointments, blocks, hours, team, wallet | appointments | appointments, clients, professionals, services, tenants |
| consumption | appointments, blocks, google, products, team | appointments, services | appointment_products, appointments, clients, products, service_products, services, stock_moves |
| contacts | clients, google, install, native, onboarding, push, team | google, native, notifications, onboarding, team | clients, contact_shares, professionals |
| dashboard | appointments, blocks, calendar, clients, finance, google, hours, messaging, returns, services, team | — | clients |
| deposit-proofs | appointments, google, messaging, payments, push, reminders, wallet | api, messaging | appointments, clients, deposit_proofs, messages, services, tenants |
| fichas | — | appointments, clients | client_fichas, clients, tenants |
| finance | appointments, management, salon, services, team, wallet | appointments, dashboard, management, products, salon, team, worker | appointments, client_ledger, clients, expense_categories, expenses, professionals, recurring_expenses, services, tenants |
| fixed-slots | appointments, blocks, clients, google, hours, messaging, owner-notices, push, team, wallet | appointments, clients, wallet, worker | appointment_services, appointments, client_ledger, client_packages, clients, fixed_slot_misses, fixed_slots, professionals, services, tenants |
| glass | admin | public-booking, recent-actions, shell | — |
| google | appointments, calendar-feed, contacts, install, native, salon, team | appointments, billing, blocks, chamados, consumption, contacts, dashboard, deposit-proofs, fixed-slots, messaging, payments, public-booking, recent-actions, reschedule-offers, salon, settings, shell, team, waitlist, whatsapp | appointments, blocks, clients, google_event_links, professionals, services, tenants |
| hours | appointments, blocks, services, team | appointments, calendar, conferencia, dashboard, fixed-slots, management, messaging, onboarding, owner-notices, payments, public-booking, returns, settings, siri, team, waitlist, wallet | professionals, slot_lists, working_hours |
| install | — | calendar-feed, contacts, google, native, onboarding, push, team, whatsapp | — |
| launch | admin | onboarding, support | — |
| loose-requests | messaging, reminders, team | — | appointments |
| management | clients, finance, hours, payroll, salon, settings, team | api, appointments, finance, team | — |
| messaging | admin, appointments, clients, deposit-proofs, google, hours, payments, public-booking, push, reminders, reschedule-offers, salon, shell, team, waitlist, wallet | admin, api, appointments, billing, bolha, broadcasts, chamados, clients, dashboard, deposit-proofs, fixed-slots, loose-requests, notifications, payments, public-booking, recent-actions, reminders, reschedule-offers, returns, salon, services, shell, suporte-ia, team, waitlist, wallet, welcome, whatsapp, worker | appointments, clients, messages, professionals, services, team_invites, tenants, unclear_replies, whatsapp_meta_accounts, whatsapp_meta_templates |
| native | clients, contacts, install, push, siri, widget | api, clients, contacts, google, onboarding, push, salon | — |
| notifications | appointment-history, appointments, contacts, messaging, public-booking, recent-actions, waitlist | appointment-history, chamados, public-booking, waitlist | — |
| onboarding | contacts, hours, install, launch, native, owner-notices, push, reminders, salon | contacts, team | working_hours |
| owner-notices | admin, clients, hours, push, settings, suporte-ia, team | admin, appointments, fixed-slots, onboarding, settings, worker | appointments, blocks, clients, messages, owner_notices, push_subscriptions, tenants |
| payments | appointments, calendar-feed, google, hours, messaging, push, reminders, salon, team, wallet | admin, api, appointments, billing, deposit-proofs, messaging, payroll, public-booking, recent-actions, reminders, wallet, worker | appointments, client_ledger, client_packages, clients, deposit_proofs, payment_accounts, payment_events, payments_online, professionals, services, tenants |
| payroll | payments, push, salon, team, wallet, whatsapp | api, management, salon, team | payroll_adjustments, payroll_closings, payroll_lines, payroll_receipts, professionals, tenants |
| products | blocks, finance, sales, salon, team | consumption, sales | expenses, products, stock_moves |
| sales | appointments, blocks, finance, payments, products, team, wallet | clients, finance, payments, salon | product_sale_items, product_sales, stock_moves |
| public-booking | appointments, blocks, glass, google, hours, messaging, notifications, payments, push, reminders, reschedule-offers, services, shell, team, waitlist, wallet | messaging, notifications, settings, team, worker | appointment_services, appointments, clients, memberships, payment_accounts, payments_online, professionals, public_booking_attempts, public_booking_codes, public_booking_devices, services, tenants, waitlist_entries |
| push | appointments, install, native, settings, team | admin, api, appointment-history, billing, contacts, deposit-proofs, fixed-slots, messaging, native, onboarding, owner-notices, payments, payroll, public-booking, reminders, reschedule-offers, settings, team, waitlist, worker | push_subscriptions, tenants |
| recent-actions | appointment-history, appointments, blocks, glass, google, messaging, payments, team, wallet | notifications, search | appointment_events, appointments, blocks, client_ledger, clients, messages, professionals, services, tenants |
| reminders | appointments, broadcasts, messaging, payments, push, reschedule-offers, salon, team, wallet | appointment-history, appointments, chamados, deposit-proofs, loose-requests, messaging, onboarding, payments, public-booking, reschedule-offers, settings, whatsapp, worker | appointments, tenants |
| reschedule-offers | appointments, google, messaging, push, reminders | appointments, messaging, public-booking, reminders | appointments, clients, reschedule_offers, services, tenants |
| retention | bolha | worker | — |
| returns | appointments, blocks, hours, messaging, team | appointments, clients, dashboard | appointment_services, appointments, clients, services |
| salon | appointments, finance, google, messaging, native, payroll, team, welcome | billing, calendar-feed, clients, finance, google, management, messaging, onboarding, payments, payroll, products, reminders, settings, team | appointments, clients, expense_categories, expenses, professionals, services, tenant_features, tenants |
| search | appointments, recent-actions | — | — |
| services | appointments, blocks, consumption, messaging, team, wallet | appointments, clients, dashboard, finance, hours, public-booking, team, wallet | appointment_services, appointments, clients, professionals, service_professionals, services, tenants |
| settings | billing, calendar-feed, chamados, google, hours, owner-notices, public-booking, push, reminders, salon, shell, support, team, wallet, whatsapp | management, owner-notices, push | icloud_calendars, professionals, tenants |
| shell | appointments, billing, google, messaging, team | messaging, public-booking, settings, team | — |
| siri | appointments, atalhos, blocks, hours, team | api, native | — |
| suporte-ia | admin, bolha, chamados, messaging, support, whatsapp | api, billing, bolha, owner-notices, worker | — |
| support | admin, chamados, launch | admin, api, settings, suporte-ia, welcome, worker | — |
| team | appointments, billing, calendar-feed, contacts, finance, google, hours, install, management, messaging, onboarding, payroll, public-booking, push, salon, services, shell, wallet | api, appointment-history, appointments, atalhos, billing, blocks, broadcasts, calendar, calendar-feed, clients, conferencia, consumption, contacts, dashboard, finance, fixed-slots, google, hours, loose-requests, management, messaging, owner-notices, payments, payroll, products, public-booking, push, recent-actions, reminders, returns, salon, services, settings, shell, siri, waitlist, wallet, whatsapp, widget | appointments, blocks, professionals, slot_lists, team_invites, tenants, working_hours |
| tour | — | — | — |
| update | — | — | — |
| waitlist | appointments, blocks, google, hours, messaging, notifications, push, team, wallet | appointment-history, appointments, clients, messaging, notifications, public-booking, worker | appointments, clients, messages, services, tenants, waitlist_entries, waitlist_offers |
| wallet | appointments, blocks, clients, fixed-slots, hours, messaging, payments, services, team | appointments, clients, conferencia, deposit-proofs, finance, fixed-slots, messaging, payments, payroll, public-booking, recent-actions, reminders, services, settings, team, waitlist, worker | appointment_services, appointments, client_ledger, client_packages, clients, package_nudges, package_templates, payments_online, professionals, promotions, services, tenants |
| welcome | auth, messaging, support | auth, salon | — |
| whatsapp | billing, google, install, messaging, reminders, team | appointments, clients, payroll, settings, suporte-ia, worker | tenants, whatsapp_meta_accounts, whatsapp_meta_templates |
| widget | atalhos, team | api, native | api_tokens |

## Fluxos que cruzam módulos

- **Agendar**: `NewAppointmentSheet` → `appointments/actions.createAppointment` → `core.insertAppointment` (trava `blocks/core.lockTenant`, checa bloqueio/sobreposição) → `google/server.syncAppointmentSafe` → `messaging/booking-send.sendBookingMessage` → `BookingOverlay` (Órbita, cada etapa só fica verde quando o servidor responde).
- **Mudança na agenda**: gravação em `appointments` com autor no `withTenant` → trigger → `appointment_events` → cartão (Histórico), sino e worker `agenda-changes` → push ([avisos-push.md](avisos-push.md)).
- **Desfazer**: `recent-actions/undo.undoAction` → `setStatus`/`moveAppointment` ou `wallet/core.reversePayment` → Google e, só com a caixa marcada, WhatsApp ([ultimas-acoes.md](ultimas-acoes.md)).
- **Lembrete**: worker (5 min) → `reminders/run.runReminders` → `core.sendReminders` (1º/2º aviso via `messaging/port`) → `nudge.sendNudges` → `no-reply.notifyNoReplies` (push à dona).
- **Resposta da cliente**: Evolution → `api/whatsapp/webhook` (segredo na URL, `messaging/webhook-url`) → `messaging/inbound.handleInbound` → `replies.parseIntent` / IA `classify` + `ai-policy.planAiReply` → muda status do agendamento → push + sino (`notifications/core`).
- **Avisos do dia**: worker (5 min) → `owner-notices/run` → `plan.dueNotices` (regra pura) → `core.runTenantNotices` (textos, frases do mês aprovadas e clima) → `push/webpush`; `owner_notices` garante uma vez por dia.
- **Frases do mês**: worker `notice-month` → `owner-notices/month-run` → `generate` (IA) → `platform_notice_months` → aviso ao dono → aprovação em `/admin/frases` → sorteio em `owner-notices/run`.
- **Vagas**: `hours/slots` (expediente − agendamentos − bloqueios − eventos Google) → `ShareSheet`/`CustomSheet` → texto `share-text`.
- **Retorno da cliente**: Concluir → `appointments/core.setStatus` grava `return_due_on` → `returns/ReturnPrompt` sugere dias/horários (`freeSlots`) → agendar normal; "Para chamar" em Clientes lista quem está no prazo.
- **Suporte**: salão abre chamado em Ajustes > Ajuda → `chamados/core.openTicket` → aviso ao dono (`notifyOwner`) → resposta em `/admin/suporte` (`chamados/admin-actions.answerTicket`) → push (`chamados/push.pushTicketNews`: resposta esperada só a quem abriu ou, sem autor, à dona; o resto à dona e a quem abriu).
- **Suporte pelo WhatsApp**: `bolha/handle` → `chamados/whatsapp` → aviso ao dono (`notifyTicket`) → `/admin/suporte` (`chamados/admin-write.teamWrite`) → fila `wa_status` → worker `support-ticket-outbox` → WhatsApp. Com `in_app`, a volta é só aviso com link e a resposta é no sistema (Painel → `TicketSheet`); o que chega pelo WhatsApp não é gravado.
- **Agente dos chamados**: falha de envio (`messaging/send-failures`) → worker `support-ticket-agent` → `chamados/agente` (`findings` → `diagnose` → `support_ticket_runs`) → aviso ao dono → aprovação em `/admin/suporte` (`decide`) → fila do chamado e, no reenvio, `appointments.booking_retry_at` → `send-reminders`.
- **Login no app da loja**: `api/native-auth/start` (challenge) → Google no navegador do sistema → `finish` (código de uso único, 2 min) → `br.app.bubbly://auth` → `exchange` confere o segredo e abre a sessão na WebView.
- **Atualização do app**: `AutoUpdate` compara `api/version` ao abrir/voltar ao app; recarrega só sem sheet/diálogo/campo em foco; depois só o toast "App atualizado".

## Jobs do worker (pg-boss)

| Fila | Quando | Faz |
| --- | --- | --- |
| `send-reminders` | a cada 5 min | 1º e 2º aviso, respostas guardadas da noite, "não respondeu" (push) |
| `agenda-changes` | 1 min | push do que a equipe mudou na agenda de quem atende (`appointment-history/push-run`) |
| `owner-notices` | a cada 5 min | avisos do dia no celular da dona (bom dia, folga, fim do expediente, semana, feriados) |
| `notice-month` | 10:00 BRT | gera as frases do mês dos avisos (uma chamada de IA para todos) e lembra o dono de aprovar; precisa `ANTHROPIC_API_KEY` e `ADMIN_USER_IDS` no worker |
| `waitlist-offers` | a cada 5 min | horário que abriu e serve a alguém da lista de espera: push |
| `auto-done` | a cada 5 min | conclui o que terminou e ninguém fechou (sem WhatsApp) |
| `fixed-slots` | 00:20 BRT | marca as próximas 4 semanas dos horários fixos e avisa o dia que não deu |
| `payments-sync` | a cada 5 min | confere pagamentos do Mercado Pago e libera reserva vencida do link público |
| `billing-sync` | a cada 15 min | confere assinaturas do Bubbly (`BILLING_ENABLED` ou `BILLING_CHECKOUT_ENABLED`) |
| `account-closure` | de hora em hora | pós-cancelamento: só consulta, aviso e limpeza (só `BILLING_ENABLED`) |
| `wa-alerts` | a cada 5 min | saldo de mensagens do WhatsApp pago pela Bubbly (só `gupshup`, com ou sem `BILLING_ENABLED`): push à dona aos 80% e quando para (`billing/wa-alerts`); precisa de push configurado no worker |
| `package-nudges` | 10:00 BRT | aviso de saldo do pacote (só com a chave ligada) |
| `whatsapp-meta-sync` | de hora em hora | confere modelos e quedas do WhatsApp oficial (só `WHATSAPP_META_ENABLED`) |
| `whatsapp-gupshup-sync` | minuto 45 de cada hora | só com `WHATSAPP_GUPSHUP_ENABLED` (desligada, nem agenda): qualidade, modelos e conta banida de cada salão conectado (`messaging/gupshup-sync`); saldo da carteira abaixo de US$ 20 avisa o dono (`gupshup-watch`, no máximo 1 aviso a cada 24h) |
| `whatsapp-gupshup-token` | 09:00 BRT | só com a mesma chave: avisa o dono que o token geral da Gupshup vence (14, 7, 2 dias e daí todo dia) ou está ilegível; ntfy e push |
| `recurring-expenses` | 00:10 BRT | lança no mês atual as despesas fixas ativas que ainda não entraram (idempotente) |
| `retention` | 04:15 BRT | apaga `access_log` > 200 dias, `messages` > 365, conversa da IA sem cadastro > 30 dias, `ai_runs` > 365, `admin_audit_log` > 365, `admin_step_up` > 7 dias, chamado resolvido > 365 dias (sem salão, 90), falha de envio > 30 dias, `whatsapp_gupshup_ids` > 90 dias |
| `support-wa-watch` | a cada 5 min | número de suporte da Bubbly sem conexão: avisa o dono por ntfy e push (precisa `NTFY_TOPIC_URL` no worker) |
| `support-ticket-outbox` | 1 min | avisos dos chamados pelo número de suporte (`chamados/outbox`); com o número fora do ar esperam na fila |
| `support-ticket-agent` | 1 min | investiga os chamados novos e guarda a sugestão para o dono aprovar (`chamados/agente/runs`); só com o agente ligado; precisa `ANTHROPIC_API_KEY` no worker |
| `support-ticket-nudge` | de hora em hora, 9h às 20h BRT | lembrete ao chamado `in_app` em "Esperando você" há 24 h (`chamados/nudge`): mensagem, push e aviso na fila |
| `support-ticket-close` | 10:00 BRT | encerra o chamado em "Esperando você" há 7 dias sem resposta, com aviso (sem `in_app`, mensagem dela no WhatsApp segura) |
| `admin-digest` | 09:00 BRT | resumo do dia anterior ao dono (precisa `ADMIN_USER_IDS` no worker) |
| `birthdays` | 09:00 BRT (`0 12 * * *`) | parabéns automático (`clients/birthday-run`): só salões com `birthday_auto_send` e WhatsApp; janela 9h-20h; idempotente por cliente/ano (`birthday_sends`) |

Partida do worker: desagenda `push-pendencias` (antiga) e reaponta o webhook de todas as instâncias.
