# Ligações entre módulos

Leia quando a mudança cruza módulos, muda assinatura usada por outra feature ou mexe no worker. Tabela de módulos: [README.md](README.md).

## Matriz de ligações (imports entre features)

Gerada por varredura de `@/features/*`. "Usa" = depende de; "Usado por" = quem quebra se a assinatura mudar.

| Feature | Usa | Usado por (além das telas) | Tabelas |
| --- | --- | --- | --- |
| appointments | blocks, calendar, clients, google, hours, messaging, services, whatsapp | calendar, clients, finance, google, hours, messaging, push, shell, nav | appointments, appointment_services, clients, services, blocks |
| blocks | — | appointments, hours | blocks, appointments |
| calendar | appointments, hours | appointments | appointments |
| clients | appointments, messaging | appointments | clients, appointments |
| contacts | google | — | clients |
| returns | appointments, blocks, hours | appointments (AppointmentCard, setStatus) | appointments (return_due_on, return_skipped_at), services (return_days) |
| finance | appointments | products (`insertExpense`, `monthRange`) | appointments, expenses, recurring_expenses |
| products | finance, blocks, salon (tipo) | nav | products, stock_moves, expenses (compra lançada) |
| google | appointments | appointments, contacts, shell | tenants, appointments, blocks, clients |
| calendar-feed | appointments | ajustes, appointments (DaySchedule), vagas | tenants (calendar_token_hash, calendar_hide_names, icloud_calendar_url), appointments, blocks (source icloud, external_uid, converted_at), clients, services |
| hours | appointments, blocks, services | appointments, calendar, owner-notices | working_hours, slot_lists, blocks |
| messaging | appointments, push, reminders | appointments, clients, notifications, reminders, shell, whatsapp, webhook, worker | messages, appointments, clients, tenants |
| notifications | messaging | nav (sino) | messages (via messaging) |
| owner-notices | hours, push | worker, brand | owner_notices, push_subscriptions, appointments, blocks |
| push | appointments | messaging, owner-notices, reminders, webhook, worker | push_subscriptions |
| reminders | messaging, push | messaging, nav, worker | appointments, tenants (configs) |
| salon | — | ajustes, perfil | tenants |
| services | — | appointments, hours | services, service_categories |
| shell | appointments, google, messaging, whatsapp | nav, ajustes | — |
| tour / install / update | — | layout, ajustes, login | — |
| support | admin (guard, audit, alerts), push | telas agenda, ajustes, admin | support_messages, platform_notices, platform_notice_dismissals |
| wallet | appointments (tipo PaymentMethod, pricing) | appointments (core: pacote e promoção; BookingSteps), settings (summary) | client_ledger, tenants (política), package_templates, client_packages, promotions, appointments.promotion_id |
| whatsapp | messaging | appointments, shell | tenants (instância) |
| admin | messaging, push, support | telas admin, nav (`isAdmin`), `lib/auth`, retention, support, worker | admin_audit_log, leitura de todas as tabelas como dono do banco |
| native | install | layout, login, `.well-known`, `api/native-auth`, clients, contacts | verification (código de uso único do Better Auth) |
| billing | payments (assinatura `verifyMpSignature`, erros do gateway) | worker, webhook `api/billing/mercadopago`, admin (em andamento), settings (seção Plano, em andamento) | billing_subscriptions, billing_payments, billing_events |
| retention | admin | worker | access_log, messages, admin_audit_log, admin_step_up |
| management | team (comissão, papéis), hours, clients (retornos), salon (features), settings (`hoursSummary`) | nav (menu), telas gestao/meus-numeros/imprimir, `api/gestao/planilha` | appointments, appointment_services, blocks, working_hours, professionals, clients, tenant_features (só leitura) |
| atalhos | appointments, dashboard (rules) | rotas da API | api_tokens, appointments (leitura) |
| widget | atalhos (token, `loadRows`, limite), team (`membershipOf`, `listProfessionals`) | native (`WidgetLink`), rota `api/v1/widget/agenda` | api_tokens (escopo `widget`), appointments (leitura) |
| auth | — | `lib/auth`, tela `redefinir-senha` | tabelas do Better Auth |

## Fluxos que cruzam módulos

- **Agendar**: `NewAppointmentSheet` → `appointments/actions.createAppointment` → `core.insertAppointment` (trava `blocks/core.lockTenant`, checa bloqueio/sobreposição) → `google/server.syncAppointmentSafe` → `messaging/booking-send.sendBookingMessage` → `BookingOverlay` (Órbita, cada etapa só fica verde quando o servidor responde).
- **Lembrete**: worker (5 min) → `reminders/run.runReminders` → `core.sendReminders` (1º/2º aviso via `messaging/port`) → `nudge.sendNudges` → `no-reply.notifyNoReplies` (push à dona).
- **Resposta da cliente**: Evolution → `api/whatsapp/webhook` (segredo na URL, `messaging/webhook-url`) → `messaging/inbound.handleInbound` → `replies.parseIntent` / IA `classify` + `ai-policy.planAiReply` → muda status do agendamento → push + sino (`notifications/core`).
- **Avisos do dia**: worker (5 min) → `owner-notices/run` → `plan.dueNotices` (regra pura) → `core.runTenantNotices` (textos/IA/clima) → `push/webpush`; `owner_notices` garante uma vez por dia.
- **Vagas**: `hours/slots` (expediente − agendamentos − bloqueios − eventos Google) → `ShareSheet`/`CustomSheet` → texto `share-text`.
- **Retorno da cliente**: Concluir → `appointments/core.setStatus` grava `return_due_on` → `returns/ReturnPrompt` sugere dias/horários (`freeSlots`) → agendar normal; "Para chamar" em Clientes lista quem está no prazo.
- **Suporte**: salão escreve em Ajustes > Ajuda → `support/core.sendSupportMessage` → push ao dono (`notifyAdmins`) → resposta em `/admin/suporte` → push ao salão (`sendToAll`).
- **Login no app da loja**: `api/native-auth/start` (challenge) → Google no navegador do sistema → `finish` (código de uso único, 2 min) → `br.app.bubbly://auth` → `exchange` confere o segredo e abre a sessão na WebView.
- **Atualização do app**: `AutoUpdate` compara `api/version` ao abrir/voltar ao app; recarrega só sem sheet/diálogo/campo em foco; depois só o toast "App atualizado".

## Jobs do worker (pg-boss)

| Fila | Quando | Faz |
| --- | --- | --- |
| `send-reminders` | a cada 5 min | 1º e 2º aviso, respostas guardadas da noite, "não respondeu" (push) |
| `owner-notices` | a cada 5 min | avisos do dia no celular da dona (bom dia, folga, fim do expediente, semana, feriados) |
| `recurring-expenses` | 00:10 BRT | lança no mês atual as despesas fixas ativas que ainda não entraram (idempotente) |
| `retention` | 04:15 BRT | apaga `access_log` > 200 dias, `messages` > 365, `admin_audit_log` > 365, `admin_step_up` > 7 dias |
| `support-wa-watch` | a cada 5 min | número de suporte da Bubbly sem conexão: avisa o dono por ntfy e push (precisa `NTFY_TOPIC_URL` no worker) |
| `admin-digest` | 09:00 BRT | resumo do dia anterior ao dono (precisa `ADMIN_USER_IDS` no worker) |
| `birthdays` | 09:00 BRT (`0 12 * * *`) | parabéns automático (`clients/birthday-run`): só salões com `birthday_auto_send` e WhatsApp; janela 9h-20h; idempotente por cliente/ano (`birthday_sends`) |

Partida do worker: desagenda `push-pendencias` (antiga) e reaponta o webhook de todas as instâncias.
