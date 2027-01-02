# Mapa de módulos

Ache o módulo da task, leia a coluna "Mexeu aqui? Confira" e abra **só** a ficha dele (e a do vizinho com ligação forte).

## Como o app funciona

App (PWA e lojas) de agenda e gestão para quem atende com hora marcada. O **agendamento** é o centro: quase tudo cria, lê ou muda um. Web e worker (jobs a cada poucos minutos) usam o mesmo Postgres, separado por estabelecimento (RLS).

```
Entra um horário ── a profissional (Agenda) · cliente pelo link /s/<nome> · horário fixo (robô) · lista de espera
      │ insertAppointment: trava, bloqueio, conflito, pacote e promoção
      ├─ sai: mensagem no WhatsApp, Google Agenda, link do iPhone, push e sino, widget e Siri
      ├─ ocupa: vagas (expediente − agendamentos − bloqueios − eventos externos)
Antes   ── worker manda lembretes; a resposta da cliente (regras + IA) confirma, remarca ou cancela
Sinal   ── Mercado Pago ou comprovante por foto (IA) confirma o horário e entra na carteira da cliente
Depois  ── concluir (ou sozinho) → carteira, financeiro, estoque, retorno e ficha da cliente
Equipe  ── cada horário é de um profissional: permissões, comissão, Gestão, fechamento
Por fora ── Bubbly cobra o assinante (planos) · dono usa /admin · IA de suporte atende no WhatsApp da Bubbly
```

## Módulos

| Módulo | Ficha | Pastas | Finalidade | Mexeu aqui? Confira | Status |
| --- | --- | --- | --- | --- | --- |
| Agenda | [agenda.md](agenda.md) | `features/appointments`, `features/appointment-history` (histórico), `features/calendar`, `features/conferencia`, `features/blocks`, `features/consumption` (produtos ao concluir), `features/dashboard` (Painel no desktop), telas `agenda`, `calendario`, `pendencias` | Agendar, editar, remarcar, status, bloqueios/pausas, dia/mês/ano | Google (sync), WhatsApp (msg de agendamento), lembretes, financeiro (valores), vagas (horário ocupado), sino/push | Na main |
| Últimas ações | [ultimas-acoes.md](ultimas-acoes.md) | `features/recent-actions` | Desfazer o que fez | Histórico, carteira, sino, busca | Na main |
| Clientes | [clientes.md](clientes.md) | `features/clients`, `features/contacts`, `features/fichas` (ficha técnica), tela `clientes` | Cadastro, busca, cartão da cliente, importar contatos | Agenda (cliente do agendamento), WhatsApp (telefone/conversa), Google Contatos | Na main |
| Serviços | [servicos.md](servicos.md) | `features/services`, tela `servicos` | Catálogo: valor, duração, cor, ordem, pausar | Agenda (preço/duração), vagas (duração), financeiro (pizza), cores `--svc-*` | Na main |
| Vagas e expediente | [vagas.md](vagas.md) | `features/hours`, `features/holidays`, tela `vagas`, Ajustes > Expediente | Expediente/pausa por dia, horários livres, texto para divulgar | Agenda e bloqueios (ocupado), Google importado, avisos do dia (folga/fim do expediente) | Na main |
| Agendamento online | [agendamento-online.md](agendamento-online.md) | `features/public-booking`, Ajustes > Agendamento online (`ajustes/agendamento`) | Link público `/s/<nome>` por onde o cliente marca sozinho (com equipe, escolhe o profissional) | Vagas (`loadFreeSlots`), Agenda (grava pelo mesmo `insertAppointment`), WhatsApp (código), Ajustes | Na main |
| Retorno da cliente | [agenda/cartao-e-status.md](agenda/cartao-e-status.md) (Retorno) e [servicos.md](servicos.md) | `features/returns` | Retorno aproximado por serviço, data prevista ao concluir, pergunta "Marcar o retorno?" com vagas | Serviços (`return_days`), agenda (`setStatus`), vagas (`freeSlots`), QuickBook | Na main |
| Horário fixo | [carteira/horario-fixo.md](carteira/horario-fixo.md) | `features/fixed-slots` | Mesmo dia e hora toda semana, marcado pelo robô nas próximas 4 semanas | Agenda (`insertAppointment`), pacotes, Google, WhatsApp, worker | Na main |
| Lista de espera | [vagas.md](vagas.md) e [agenda/agendar.md](agenda/agendar.md) | `features/waitlist` | Fila por serviço; horário que abre vira aviso ou oferta pelo WhatsApp | Vagas, agendamento (`markBooked`), link público, resposta da cliente, sino, worker | Na main |
| Divulgação (Empresa) | [whatsapp/envio.md](whatsapp/envio.md) | `features/broadcasts` | Promoção só para quem autorizou, enviada aos poucos; ainda sem tela | Clientes (consentimento), WhatsApp, lembretes (envia na rodada) | Sem tela |
| Financeiro | [financeiro.md](financeiro.md) | `features/finance`, tela `financeiro` | Previsto/recebido por período, despesas (avulsas e fixas mensais), pizza por serviço; no Empresa, aba Equipe (faturado por profissional) | Agenda (valores, desconto, status), serviços, produtos (compra lançada como despesa "Produtos") | Na main |
| Produtos e vendas | [produtos.md](produtos.md), [vendas.md](vendas.md) | `features/products`, `features/sales`, tela `produtos` | Catálogo, estoque por extrato, vender ou cobrar com QR | Financeiro, carteira, pagamentos, blocks, agenda, nav | Na main |
| Carteira da cliente | [carteira.md](carteira.md) | `features/wallet`, `features/payments`, `features/deposit-proofs` (comprovante por foto), telas `pagamentos` e `planos` | Extrato imutável do dinheiro da cliente (sinal, crédito, devolução, pacotes), política de cancelamento/falta, Pix | Agenda (`insertAppointment`, `setPayment`), clientes (anonimizar), financeiro (caixa x ganhos), Ajustes | Na main |
| WhatsApp e conversas | [whatsapp.md](whatsapp.md) | `features/messaging`, `features/whatsapp`, `features/notifications`, `api/whatsapp/webhook` | Conectar número (Evolution), receber/enviar, IA lê respostas, sino | Lembretes, agenda (status muda), push, Ajustes | Na main |
| Lembretes | [lembretes.md](lembretes.md) | `features/reminders`, `features/reschedule-offers` (oferta de novos horários), `features/loose-requests` (pedido solto), worker | 1º/2º aviso, "não respondeu", textos editáveis | WhatsApp (porta de envio), push, agenda (status), worker | Na main |
| Avisos do dia e push | [avisos-push.md](avisos-push.md) | `features/owner-notices`, `features/push`, worker | Push para a profissional (bom dia, folga, fim do expediente, semana, feriados); frases do mês geradas uma vez para todos | Vagas (expediente), agenda, clima/localização, worker, VAPID, Admin (aprovação) | Na main |
| Google | [google.md](google.md) | `features/google` | Login Google, espelhar agendamentos no Google Agenda, importar eventos como ocupado | Agenda, vagas/bloqueios, contatos, Ajustes > Calendários | Na main |
| Calendário do iPhone | [calendario-iphone.md](calendario-iphone.md) | `features/calendar-feed`, rota `api/calendar/[token]` | Link assinado (webcal/ICS) com os agendamentos e leitura do calendário público do iCloud (eventos cinza, "Transformar em agendamento") | Agenda (bloqueios `icloud`, `fromBlockId`), Google (dedup), Vagas (ocupado), Ajustes > Calendários | Na main |
| Perfil, Ajustes e casca | [perfil-ajustes.md](perfil-ajustes.md) | `features/salon`, `features/onboarding` (primeiro acesso), `features/welcome` (boas-vindas), `features/tour`, `features/install`, `features/update`, `features/shell`, `features/settings`, telas `perfil`, `ajustes` (lista) e `ajustes/<secao>` | Dados do salão/pessoa, mascote/tema, IA, lista de Ajustes e seções, tour (2 balões), instalar PWA, atualização automática (toast) | As seções de Ajustes mostram cartões de outros módulos | Na main |
| Marca e UI | [marca-ui.md](marca-ui.md); vidro e padrão das peças em [liquid-glass.md](liquid-glass.md) | `components/*`, `app/globals.css`, `features/glass`, `features/ajuda-acoes` | Mascote, toasts, nav, componentes base | Toda tela; mascote também no push | Na main |
| Conversa e casca do Duet | [conversa.md](conversa.md) | `features/conversa`, `features/duet`, tela `conversa` | Topo, barra, menu e transições novas no celular; conversa que lê em código, mostra cartões e resolve novidades do salão | Sino (`notifications`), agenda e financeiro (actions dos cartões), nav, `telas.ts` a cada tela nova | Na main, só nas contas da plataforma (`DUET`) |
| Busca de funcionalidades | [busca.md](busca.md) | `features/search`, `components/nav/SearchButton.tsx`, `Shortcuts` (Ctrl K) | Lupa em toda tela e Ctrl+K: busca local por telas, seções de Ajustes e folhas, com botões que levam direto ao destino | Toda tela nova, seção de Ajustes ou folha por parâmetro (entra no `CATALOG`), nav (`PageShell`, `SideNav`), suporte (`?texto=`), financeiro (`?abrir=despesa`) | Na main |
| Painel do dono | [admin.md](admin.md) | `features/admin`, `features/launch` (feedback), telas `admin/*` | Painel só do dono do produto: só login + `ADMIN_USER_IDS`, registro de acesso; visão geral com números reais da plataforma; assinantes e pagamentos vazios até a cobrança chegar | Auth (login), retenção (worker), cabeçalhos (`next.config.ts`), `proxy.ts`, privacidade | Na main (assinantes e pagamentos vazios até a cobrança) |
| Suporte e avisos do dono | [suporte.md](suporte.md) | `features/chamados`, `features/support`, `features/suporte-ia` (agente no WhatsApp), `features/comandos-dono`, telas `ajustes/suporte`, `admin/suporte`, `admin/avisos` | Chamados salão ↔ dono (agente investiga, dono aprova), avisos do dono no Painel de todos os salões | Painel (cartões no topo), Ajustes (linha Ajuda), admin (menu, registro), push (`notifyAdmins`, `sendToAll`) | Na main |
| Apps da loja | [apps-loja.md](apps-loja.md) | `mobile/`, `codemagic.yaml`, `features/native`, `app/.well-known` | Casca Capacitor do Android e iPhone que carrega o app web; links do domínio abrem o app | Domínio do app (`server.url`), instalar PWA (`isNativeShell`), login Google e push no app, regras de loja (sem venda no app), tela "Baixe o Bubbly" (`StoreGate`, exceções), chave da App Store (`app-store.json`), selo do site (só no rodapé), `MIN_ANDROID_BUILD` e a tarefa de `loja.yml` | Na main |
| Siri e Atalhos | [atalhos.md](atalhos.md) | `features/atalhos`, `features/siri`, rotas `api/v1/{atalhos,siri}`, `mobile/ios/.../Siri` | A Siri lê agenda, próximo cliente, livres e resumo; só leitura | Agenda (`listDay`), `api_tokens`. Frase falada: sem build; comando: com build | Atalhos antigos no ar; a Siri do app só chega às pessoas numa versão nova do app, ainda não publicada |
| Widget Android | [widget.md](widget.md) | `features/widget`, `features/native/widget*`, `mobile/android/.../widget`, rota `api/v1/widget/agenda` | Widget "Próximo horário" na tela inicial do Android: próximo cliente, horário e quantos faltam; só leitura | Atalhos (`api_tokens`, `loadRows`), equipe (`membershipOf`), apps da loja (plugin local), layout `(app)` | Na main |
| Assinatura do Bubbly | [assinatura.md](assinatura.md) | `features/billing`, `api/billing/mercadopago`, worker `billing-sync`, `scripts/site-planos.mjs`, tela `ajustes/plano` | Planos e cobrança do assinante pelo Mercado Pago da WEB CODE (desligada por `BILLING_ENABLED`), direitos por plano sem bloqueio, regra do pós-cancelamento, preços no site | Carteira (não confundir com o sinal), Painel do dono (Assinantes e Pagamentos), worker, site (`plans.json`), Ajustes (seção Plano) | Na main |
| Plataforma | [plataforma.md](plataforma.md) | `db`, `lib`, `worker`, `proxy.ts`, `api/*`, `scripts`, `features/auth` (esqueci a senha), `features/retention`, `features/offline` (agenda sem internet), `lib/legal.ts` | Auth, estúdio/RLS, migrations, worker, retenção LGPD, privacidade/termos, deploy, backup | Tudo | Na main |
| Agenda automática | [agenda-automatica.md](agenda-automatica.md) | `features/agenda-ia`, `features/ai` | IA que agenda | WhatsApp | Base |
| Bolha (mascote, IA do WhatsApp do salão, bot da Bubbly) | [bolha.md](bolha.md) | `features/messaging` (IA das respostas), `features/bolha`, `api/whatsapp/bolha`, `components/brand` | Três coisas com o nome Bolha: a IA que lê respostas das clientes, o bot de vendas/suporte da Bubbly e o mascote | WhatsApp, lembretes, avisos e push (aviso à equipe), admin, marca e UI | Na main; o bot ainda sem número ligado; Tela de regras da IA só plano |
| Plano Empresa | [plano-empresa.md](plano-empresa.md) | `features/team`, `features/payroll`, `features/management` (equipe, convites, papéis, comissão, Gestão, fechamento) | Estabelecimento com equipe: papéis, 3 vínculos (CLT, parceria, aluguel), agenda por profissional, fechamento e pagamento da equipe | Agenda, financeiro, carteira (Mercado Pago), clientes, serviços, WhatsApp, Google/iPhone | Na main |
| Gestão e Meus números | [gestao.md](gestao.md) | `features/management`, telas `gestao`, `meus-numeros`, `(print)/gestao/imprimir`, rota `api/gestao/planilha` | Acompanhar a equipe: produção, a pagar, ocupação, sobra de horário, exportar (PDF/CSV); números da profissional | Equipe (comissão, papéis), Expediente (`getHours`), menu (`navFor`), regra do dinheiro (`seeMoney`) | Na main |
| Fechamento da equipe | [fechamento.md](fechamento.md) | `features/payroll`, `(print)/fechamentos/[id]/recibo`, rota `api/payroll/receipts`, Equipe > Regras da equipe > Fechamento da equipe | Fechar o período, ajustes, pagar com comprovante, aviso, relatório e recibo da profissional | Gestão e Meus números (barra, cartão, lista), Equipe (`Como recebe`, comissão, período), retenção (comprovante 5 anos), push | Na main |
| Equipe | [equipe.md](equipe.md) | `features/team`, tabela `professionals`, tela `equipe` (com "Regras da equipe") | Profissionais do salão e papéis (owner, admin, professional, reception) | Agenda (por profissional, a partir da 0074), Calendário do iPhone (campos copiados), Plataforma (`requireTenant`, `memberships`) | Na main |

## Por plano

- **Individual** (quem trabalha sozinha): [agenda.md](agenda.md), [clientes.md](clientes.md), [servicos.md](servicos.md), [vagas.md](vagas.md), [financeiro.md](financeiro.md), [produtos.md](produtos.md), [carteira.md](carteira.md), [google.md](google.md), [calendario-iphone.md](calendario-iphone.md), [avisos-push.md](avisos-push.md), [perfil-ajustes.md](perfil-ajustes.md) e [marca-ui.md](marca-ui.md).
- **Empresa** (equipe, papéis, comissão, fechamento): [plano-empresa.md](plano-empresa.md).
- **Bolha e IA do WhatsApp:** [bolha.md](bolha.md) (IA que lê respostas, bot da Bubbly e mascote), [whatsapp.md](whatsapp.md) e [lembretes.md](lembretes.md).

**Mexeu em tela?** Confira a ficha em `src/features/suporte-ia/guia/` (base do suporte).

**Ação nova de cancelar ou excluir** chama `confirmIdentity` ([apps-loja.md](apps-loja.md), Bloqueio do app).

## Mais

- [Ligações, fluxos que cruzam módulos e jobs do worker](_ligacoes.md)
- [O que está fora da main, dívidas e furos](_dividas.md)
- [Idiomas](idiomas.md)
