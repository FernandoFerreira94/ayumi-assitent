# Agenda automática (IA no WhatsApp)

**Atualizado em 28/12/2026.** A IA já responde no código; a chave geral está desligada em produção.

IA que vai **agendar, remarcar e cancelar** pelo WhatsApp no plano Individual. Plano em [superpowers/plans/2026-12-27-agente-ia-individual](../superpowers/plans/2026-12-27-agente-ia-individual/README.md). Já existe (parte 1, migration 0174): tabelas `ai_agent_config`, `ai_agent_levels`, `ai_conversations`, `ai_guest_messages`, `ai_usage`, `ai_runs` e `platform_ai_agent` (chave geral e tetos); `features/agenda-ia` (`access.ts`: `none`/`locked`/`ready`; `usage.ts`: 150 conversas por mês); tela **Ajustes > Agenda automática** (só a dona, só conta Individual liberada); liberação com prazo no [admin](admin.md). **Falta:** piloto com contas convidadas e venda. A IA das respostas aos lembretes continua como está. A busca de telas não lista a Agenda automática até ela ir à venda (`AUTO_AGENDA_AVAILABLE`).

## Caminho da mensagem (parte 2)
1. `messaging/inbound.ts`: depois de SAIR, comprovante e ofertas, `route-rules.ts` diz se a IA fica com a mensagem; `inbox.ts` marca `reply_due_at` = agora + 8 s. IA desligada, conversa com a pessoa (`state = 'human'`) ou a pessoa escreveu nas últimas 12 h: caminho de sempre. Resposta a uma proposta valendo vai para a IA mesmo com lembrete em aberto. Quem não é cliente só com `guests_on`, em `ai_guest_messages`.
2. Worker (`run.ts`, a cada 2 s, até 5 por vez): pega com `SKIP LOCKED`, empurra +2 min (volta se cair) e confere limites (20 respostas/hora, 30 leituras/dia por contato, orçamento, 150 conversas/mês). Só ele chama o modelo.
3. `agent.ts` só propõe; `guard.ts` barra texto que afirma marcação, link, telefone ou preço fora do catálogo. O "sim" (`yes.ts`) grava por `act.ts`, sem modelo, com o núcleo do link público (`book-core.ts`, `change-core.ts`).
4. Antes de enviar, relê: mensagem nova ou a pessoa escreveu = descarta. Textos fixos em `texts.ts`; tudo sai com `kind = 'ai'`.

Mudou `prompt.ts`, `tools.ts` ou o modelo: rode `pnpm eval:agenda` (casos fixos) e `pnpm eval:agenda:humana` (cliente simulado com erros e imprevistos, notas e custo). As duas rodam no GitHub (`.github/workflows/eval-agenda.yml`) quando esses arquivos mudam numa branch `claude/**`, com o segredo `ANTHROPIC_API_KEY` do repositório.

O modelo é obrigado a usar ferramenta (`tool_choice`) e só fala pela `responder`, e `ver_horarios` devolve todos os horários livres de até 3 dias (`slotsData`): com amostra, o modelo dizia que horário livre estava ocupado.

**Jeito de falar** (migration 0181): `voice.ts` tem tons, emojis e a frase de exemplo; `ai_agent_config.tone/emoji` viram uma linha do bloco variável do pedido, e `rules_on` desligado tira o recado (`tenants.ai_rules`) do pedido sem apagar. Muda o tom, nunca o que a IA pode fazer.

## Avisos à pessoa
O que a IA grava na agenda sai pela fila de 1 min de mudanças da agenda (`appointment-history/push-run.ts`, autor `ai`), que respeita o silêncio da noite; reserva esperando o sinal só avisa depois de paga. Pedido de remarcar ou cancelar toca na hora, como no link. `notify.ts` avisa uma vez quando a IA chama a pessoa e aos 80% e 100% das conversas do mês. Sino e Aprovar/Recusar aceitam `booked_via = 'ai'`; Pendências mostra o selo "Pela IA".

## Conversa e teste dentro do app (parte 3)
- `ui/AgentBar.tsx` no topo do `ChatSheet`, só com a IA valendo na conta (`loadConversation` devolve `attending`). `conversation-actions.ts` assume e devolve; escrever ou mandar foto pelo app também assume. Pelo celular vale a espera de 12 h. Devolver grava `given_back_at` (migration 0176): o que a pessoa escreveu antes disso não cala mais a IA.
- `test-actions.ts` + `ui/TestSheet.tsx`: conversa de teste como cliente novo, com a agenda real. A proposta volta do aparelho e passa por `checkProposal`; o "sim" usa `act.rehearse`, que desfaz a transação. Só grava `ai_runs` com `is_test`. 30 mensagens por dia por conta, dentro do orçamento, fora das conversas do mês. Funciona com a IA desligada na conta, nunca com a chave geral desligada.
- `ui/GuestList.tsx`: quem não é cliente e espera a pessoa, com link do WhatsApp.
- No e2e o modelo é falso (`e2e-model.ts`), com as mesmas travas do WhatsApp falso.

## Guarda dos dados
`retention/run.ts`: conversa sem cadastro sai 30 dias depois da última mensagem; `ai_runs` (sem texto) com 365 dias. Excluir o cliente apaga a conversa dele e a do mesmo telefone. "Baixar meus dados" traz ajustes e mensagens da IA, sem `ai_runs`. Texto público em `site/public/privacidade.html`.

## Recuo e promessa (QA 28/12)
Mensagem com recuo ("não cancela ainda", "espera": `yes.hasHesitation`) derruba a proposta: o modelo não a recebe, `aceitar_proposta` é recusado e ela sai do banco, então um "ok" depois não grava. `guard.promisesToCheck` barra "vou verificar": volta ao modelo uma vez (`consulte_agora`); repetiu, é falha.
