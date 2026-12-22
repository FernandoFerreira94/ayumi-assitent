# Mapa de módulos

Atualizado em 07/12/2026 (main em #384). Auditoria de dívidas e furos: 17/11/2026. Ache o módulo da task, leia a coluna "Mexeu aqui? Confira" e abra **só** a ficha dele (e a do vizinho com ligação forte).

| Módulo | Ficha | Pastas | Finalidade | Mexeu aqui? Confira | Status |
| --- | --- | --- | --- | --- | --- |
| Agenda | [agenda.md](agenda.md) | `features/appointments`, `features/calendar`, `features/blocks`, `features/dashboard` (Painel no desktop), telas `agenda`, `calendario`, `pendencias` | Agendar, editar, remarcar, status, bloqueios/pausas, dia/mês/ano | Google (sync), WhatsApp (msg de agendamento), lembretes, financeiro (valores), vagas (horário ocupado), sino/push | Na main |
| Clientes | [clientes.md](clientes.md) | `features/clients`, `features/contacts`, tela `clientes` | Cadastro, busca, cartão da cliente, importar contatos | Agenda (cliente do agendamento), WhatsApp (telefone/conversa), Google Contatos | Na main |
| Serviços | [servicos.md](servicos.md) | `features/services`, tela `servicos` | Catálogo: valor, duração, cor, ordem, pausar | Agenda (preço/duração), vagas (duração), financeiro (pizza), cores `--svc-*` | Na main |
| Vagas e expediente | [vagas.md](vagas.md) | `features/hours`, tela `vagas`, Ajustes > Expediente | Expediente/pausa por dia, horários livres, texto para divulgar | Agenda e bloqueios (ocupado), Google importado, avisos do dia (folga/fim do expediente) | Na main |
| Agendamento online | [agendamento-online.md](agendamento-online.md) | `features/public-booking`, Ajustes > Agendamento online (`ajustes/agendamento`) | Link público `/s/<nome>` por onde o cliente marca sozinho (Individual, sem sinal online) | Vagas (`loadFreeSlots`), Agenda (grava pelo mesmo `insertAppointment`), WhatsApp (código), Ajustes | Em revisão (PR 2.2; migration 0130 fora de produção) |
| Retorno da cliente | [agenda.md](agenda.md) (seção Retorno) e [servicos.md](servicos.md) | `features/returns` | Retorno aproximado por serviço, data prevista ao concluir, pergunta "Marcar o retorno?" com vagas | Serviços (`return_days`), agenda (`setStatus`), vagas (`freeSlots`), QuickBook | Na main |
| Financeiro | [financeiro.md](financeiro.md) | `features/finance`, tela `financeiro` | Previsto/recebido por período, despesas (avulsas e fixas mensais), pizza por serviço; no Empresa, aba Equipe (faturado por profissional) | Agenda (valores, desconto, status), serviços, produtos (compra lançada como despesa "Produtos") | Na main |
| Produtos | [produtos.md](produtos.md) | `features/products`, tela `produtos` | Catálogo de revenda e uso no salão, estoque por extrato (compra, uso, perda, contagem), sugestões por segmento | Financeiro (compra vira despesa "Produtos"), blocks (`lockTenant`), salon (segmentos), nav (grupo Gestão) | Na main |
| Carteira da cliente | [carteira.md](carteira.md) | `features/wallet`, `features/payments`, telas `pagamentos` e `planos` | Extrato imutável do dinheiro da cliente (sinal, crédito, devolução, pacotes), política de cancelamento/falta, Pix | Agenda (`insertAppointment`, `setPayment`), clientes (anonimizar), financeiro (caixa x ganhos), Ajustes | Na main |
| WhatsApp e conversas | [whatsapp.md](whatsapp.md) | `features/messaging`, `features/whatsapp`, `features/notifications`, `api/whatsapp/webhook` | Conectar número (Evolution), receber/enviar, IA lê respostas, sino | Lembretes, agenda (status muda), push, Ajustes | Na main |
| Lembretes | [lembretes.md](lembretes.md) | `features/reminders`, worker | 1º/2º aviso, "não respondeu", textos editáveis | WhatsApp (porta de envio), push, agenda (status), worker | Na main |
| Avisos do dia e push | [avisos-push.md](avisos-push.md) | `features/owner-notices`, `features/push`, worker | Push para a profissional (bom dia, folga, fim do expediente, semana, feriados) | Vagas (expediente), agenda, clima/localização, worker, VAPID | Na main |
| Google | [google.md](google.md) | `features/google` | Login Google, espelhar agendamentos no Google Agenda, importar eventos como ocupado | Agenda, vagas/bloqueios, contatos, Ajustes > Calendários | Na main |
| Calendário do iPhone | [calendario-iphone.md](calendario-iphone.md) | `features/calendar-feed`, rota `api/calendar/[token]` | Link assinado (webcal/ICS) com os agendamentos e leitura do calendário público do iCloud (eventos cinza, "Transformar em agendamento") | Agenda (bloqueios `icloud`, `fromBlockId`), Google (dedup), Vagas (ocupado), Ajustes > Calendários | Na main |
| Perfil, Ajustes e casca | [perfil-ajustes.md](perfil-ajustes.md) | `features/salon`, `features/tour`, `features/install`, `features/update`, `features/shell`, `features/settings`, telas `perfil`, `ajustes` (lista) e `ajustes/<secao>` | Dados do salão/pessoa, mascote/tema, IA, lista de Ajustes e seções, tour (2 balões), instalar PWA, atualização automática (toast) | As seções de Ajustes mostram cartões de outros módulos | Na main |
| Marca e UI | [marca-ui.md](marca-ui.md) | `components/*`, `app/globals.css` | Mascote/temas, toasts, nav (barra, menu, sino), componentes base | Toda tela; mascote também no push | Na main |
| Busca de funcionalidades | [busca.md](busca.md) | `features/search`, `components/nav/SearchButton.tsx`, `Shortcuts` (Ctrl K) | Lupa em toda tela e Ctrl+K: busca local por telas, seções de Ajustes e folhas, com botões que levam direto ao destino | Toda tela nova, seção de Ajustes ou folha por parâmetro (entra no `CATALOG`), nav (`PageShell`, `SideNav`), suporte (`?texto=`), financeiro (`?abrir=despesa`) | Em revisão |
| Painel do dono | [admin.md](admin.md) | `features/admin`, telas `admin/*` | Painel só do dono do produto: só login + `ADMIN_USER_IDS`, registro de acesso; visão geral com números reais da plataforma; assinantes e pagamentos vazios até a cobrança chegar | Auth (login), retenção (worker), cabeçalhos (`next.config.ts`), `proxy.ts`, privacidade | Na main (assinantes e pagamentos vazios até a cobrança) |
| Suporte e avisos do dono | [suporte.md](suporte.md) | `features/support`, telas `ajustes/suporte`, `admin/suporte`, `admin/avisos` | Conversa salão ↔ dono, avisos do dono no Painel de todos os salões | Painel (cartões no topo), Ajustes (linha Ajuda), admin (menu, registro), push (`notifyAdmins`, `sendToAll`) | Na main |
| Apps da loja | [apps-loja.md](apps-loja.md) | `mobile/`, `codemagic.yaml`, `features/native`, `app/.well-known` | Casca Capacitor do Android e iPhone que carrega o app web; links do domínio abrem o app | Domínio do app (`server.url`), instalar PWA (`isNativeShell`), login Google e push no app, regras de loja (sem venda no app), tela "Baixe o Bubbly" (`AndroidGate`, exceções), `data-loja` do site, `MIN_ANDROID_BUILD` e a tarefa de `loja.yml` | Na main |
| Siri e Atalhos | [atalhos.md](atalhos.md) | `features/atalhos`, rotas `api/v1/atalhos/*` (sem tela no PWA desde 23/11; Siri só no app nativo) | Chave pessoal só leitura; a Siri lê agenda de hoje/amanhã, próxima cliente e resumo do dia | Agenda (`listDay`), tabela `api_tokens` | Na main |
| Widget Android | [widget.md](widget.md) | `features/widget`, `features/native/widget*`, `mobile/android/.../widget`, rota `api/v1/widget/agenda` | Widget "Próximo horário" na tela inicial do Android: próximo cliente, horário e quantos faltam; só leitura | Atalhos (`api_tokens`, `loadRows`), equipe (`membershipOf`), apps da loja (plugin local), layout `(app)` | Em revisão (branch `claude/widget-agenda-android`; migration 0146 fora de produção) |
| Assinatura do Bubbly | [assinatura.md](assinatura.md) | `features/billing`, `api/billing/mercadopago`, worker `billing-sync`, `scripts/site-planos.mjs`, tela `ajustes/plano` | Planos e cobrança do assinante pelo Mercado Pago da WEB CODE (desligada por `BILLING_ENABLED`), direitos por plano sem bloqueio, regra do pós-cancelamento, preços no site | Carteira (não confundir com o sinal), Painel do dono (Assinantes e Pagamentos), worker, site (`plans.json`), Ajustes (seção Plano) | No PR 345 |
| Plataforma | [plataforma.md](plataforma.md) | `db`, `lib`, `worker`, `proxy.ts`, `api/*`, `scripts`, `features/auth` (esqueci a senha), `features/retention`, `lib/legal.ts` | Auth, estúdio/RLS, migrations, worker, retenção LGPD, privacidade/termos, deploy, backup | Tudo | Na main |
| Bolha (mascote, IA do WhatsApp do salão, bot da Bubbly) | [bolha.md](bolha.md) | `features/messaging` (IA das respostas), `features/bolha`, `api/whatsapp/bolha`, `components/brand` | Três coisas com o nome Bolha: a IA que lê respostas das clientes, o bot de vendas/suporte da Bubbly e o mascote | WhatsApp, lembretes, avisos e push (aviso à equipe), admin, marca e UI | Na main; o bot ainda sem número ligado; Agenda automática e tela de regras da IA só plano |
| Plano Empresa | [plano-empresa.md](plano-empresa.md) | só na branch `claude/empresa` (equipe, convites, papéis, comissão, Gestão, fechamento) | Estabelecimento com equipe: papéis, 3 vínculos (CLT, parceria, aluguel), agenda por profissional, fechamento e pagamento da equipe | Agenda, financeiro, carteira (Mercado Pago), clientes, serviços, WhatsApp, Google/iPhone | Quase tudo só em `claude/empresa`; na main só as peças reaproveitadas |
| Gestão e Meus números | [gestao.md](gestao.md) | `features/management`, telas `gestao`, `meus-numeros`, `(print)/gestao/imprimir`, rota `api/gestao/planilha` | Acompanhar a equipe: produção, a pagar, ocupação, sobra de horário, exportar (PDF/CSV); números da profissional | Equipe (comissão, papéis), Expediente (`getHours`), menu (`navFor`), regra do dinheiro (`seeMoney`) | | Na branch `claude/empresa` |
| Fechamento da equipe | [fechamento.md](fechamento.md) | `features/payroll`, `(print)/fechamentos/[id]/recibo`, rota `api/payroll/receipts`, Recursos > Fechamento da equipe | Fechar o período, ajustes, pagar com comprovante, aviso, relatório e recibo da profissional | Gestão e Meus números (barra, cartão, lista), Equipe (`Como recebe`, comissão), Recursos (período), retenção (comprovante 5 anos), push | | Na branch `claude/empresa` |
| Equipe | [equipe.md](equipe.md) | `features/team`, tabela `professionals`, telas `equipe` e `recursos` (fora de Ajustes desde o 2A) | Profissionais do salão e papéis (owner, admin, professional) | Agenda (por profissional, a partir da 0074), Calendário do iPhone (campos copiados), Plataforma (`requireTenant`, `memberships`) | | Na branch `claude/empresa` |


## Por plano

- **Individual** (quem trabalha sozinha): as fichas do núcleo, todas na main: [agenda.md](agenda.md), [clientes.md](clientes.md), [servicos.md](servicos.md), [vagas.md](vagas.md), [financeiro.md](financeiro.md), [produtos.md](produtos.md), [carteira.md](carteira.md), [google.md](google.md), [calendario-iphone.md](calendario-iphone.md), [avisos-push.md](avisos-push.md), [perfil-ajustes.md](perfil-ajustes.md) e [marca-ui.md](marca-ui.md).
- **Empresa** (equipe, papéis, comissão, fechamento): [plano-empresa.md](plano-empresa.md). Quase tudo está só na branch `claude/empresa`, não na main.
- **Bolha e IA do WhatsApp:** [bolha.md](bolha.md) (IA que lê respostas, bot da Bubbly e mascote), [whatsapp.md](whatsapp.md) e [lembretes.md](lembretes.md). Agenda automática e tela de regras da IA são só plano.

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
| `admin-digest` | 09:00 BRT | resumo do dia anterior ao dono (precisa `ADMIN_USER_IDS` no worker) |
| `birthdays` | 09:00 BRT (`0 12 * * *`) | parabéns automático (`clients/birthday-run`): só salões com `birthday_auto_send` e WhatsApp; janela 9h-20h; idempotente por cliente/ano (`birthday_sends`) |

Partida do worker: desagenda `push-pendencias` (antiga) e reaponta o webhook de todas as instâncias.

## Fora da main (17/11/2026)

- **Plano Empresa** (equipe, papéis, comissão, Gestão, fechamento): só na branch `claude/empresa`; ver [plano-empresa.md](plano-empresa.md). (A nota de 17/11 sobre `claude/pagamentos-planos` ficou superada.)
- **Desktop/tablet Fases 2, 3a e 3b**: PRs rascunho #135, #136, #143. **Revisão de UX do suporte**: PR rascunho #153.

## Dívidas e furos conhecidos (auditoria 17/11)

| Item | Onde | Risco |
| --- | --- | --- |
| IA recebe texto cortado em 500 de mensagens até 1.000 | `messaging/quota.AI_TEXT_MAX` × `ai-policy.AI_MAX_CHARS` | Baixo: classificação com metade da mensagem |
| Fuso fixo UTC-3 | `lib/dates.ts` | Baixo hoje; quebra salão fora de Brasília (AM, MT, AC, Fernando de Noronha) |
| `support_messages` sem retenção própria | `retention/run.ts` | Baixo: LGPD pede prazo |
| `sendTestNotice` sem tela | `owner-notices/actions.ts` | Código morto |
| Log com `console.error(JSON.stringify(...))` fora de `lib/log` | `reminders/run.ts` | Baixo: foge do padrão de log |
| Migrations repetidas (`0026`, `0029`) e buracos | `db/migrations` | Ordem por nome; risco de conflito com a branch de pagamentos |
| ~100 branches remotas antigas (`f*`, `feat/*`, `claude/project-thread-*`) | GitHub | Ruído; apagar só com pedido escrito do usuário |
| Push nativo (FCM/APNs) inexistente | `apps-loja.md` | App da loja no iPhone sem notificação |
| Cobrança híbrida (IAP + site) decidida em 16/11 × regra "app não vende nada" | `apps-loja.md` | Rever ao implementar billing |
| Problema antigo "Google pede reconectar sempre" | `google.md` | Sem confirmação de que foi resolvido |

