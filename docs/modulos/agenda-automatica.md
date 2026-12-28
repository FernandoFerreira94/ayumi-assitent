# Agenda automática (IA no WhatsApp)

**Atualizado em 27/12/2026.** A IA já responde no código; a chave geral está desligada em produção.

IA que vai **agendar, remarcar e cancelar** pelo WhatsApp no plano Individual. Plano em [superpowers/plans/2026-12-27-agente-ia-individual](../superpowers/plans/2026-12-27-agente-ia-individual/README.md). Já existe (parte 1, migration 0174): tabelas `ai_agent_config`, `ai_agent_levels`, `ai_conversations`, `ai_guest_messages`, `ai_usage`, `ai_runs` e `platform_ai_agent` (chave geral e tetos); `features/agenda-ia` (`access.ts`: `none`/`locked`/`ready`; `usage.ts`: 150 conversas por mês); tela **Ajustes > Agenda automática** (só a dona, só conta Individual liberada); liberação com prazo no [admin](admin.md). **Ainda não existe:** assumir/devolver a conversa e teste dentro do app. A IA das respostas aos lembretes continua como está. A busca de telas não lista a Agenda automática até ela ir à venda (`AUTO_AGENDA_AVAILABLE`).

## Caminho da mensagem (parte 2)
1. `messaging/inbound.ts`: depois de SAIR, comprovante e ofertas, `route-rules.ts` diz se a IA fica com a mensagem; `inbox.ts` marca `reply_due_at` = agora + 8 s. IA desligada, conversa com a pessoa (`state = 'human'`) ou a pessoa escreveu nas últimas 12 h: caminho de sempre. Resposta a uma proposta valendo vai para a IA mesmo com lembrete em aberto. Quem não é cliente só com `guests_on`, em `ai_guest_messages`.
2. Worker (`run.ts`, a cada 2 s, até 5 por vez): pega com `SKIP LOCKED`, empurra +2 min (volta se cair) e confere limites (20 respostas/hora, 30 leituras/dia por contato, orçamento, 150 conversas/mês). Só ele chama o modelo.
3. `agent.ts` só propõe; `guard.ts` barra texto que afirma marcação, link, telefone ou preço fora do catálogo. O "sim" (`yes.ts`) grava por `act.ts`, sem modelo, com o núcleo do link público (`book-core.ts`, `change-core.ts`).
4. Antes de enviar, relê: mensagem nova ou a pessoa escreveu = descarta. Textos fixos em `texts.ts`; tudo sai com `kind = 'ai'`.

Mudou `prompt.ts`, `tools.ts` ou o modelo: rode `pnpm eval:agenda` (precisa de `ANTHROPIC_API_KEY`).

## Avisos à pessoa
O que a IA grava na agenda sai pela fila de 1 min de mudanças da agenda (`appointment-history/push-run.ts`, autor `ai`), que respeita o silêncio da noite; reserva esperando o sinal só avisa depois de paga. Pedido de remarcar ou cancelar toca na hora, como no link. `notify.ts` avisa uma vez quando a IA chama a pessoa e aos 80% e 100% das conversas do mês. Sino e Aprovar/Recusar aceitam `booked_via = 'ai'`; Pendências mostra o selo "Pela IA".
