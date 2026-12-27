# Suporte e avisos do dono

Atualizado em 27/12/2026 (lembrete de 24 h).

**Em linguagem simples:** é o canal de ajuda, no app e no WhatsApp de suporte. A profissional abre um chamado com número, acompanha a situação e recebe a resposta no celular; o Bubbly também publica avisos que aparecem no Painel de todo mundo e pergunta, depois de uma semana, o que está achando.

**Finalidade:** o salão abre chamados com o dono do produto no app (Ajustes > Ajuda e suporte) ou pelo WhatsApp de suporte (com a IA ligada) e o dono publica avisos que aparecem como cartão no Painel de todos os salões.

## Arquivos
- Regras puras: `features/support/rules.ts` (`supportBody` limpa e limita a 2000; `noticeInput` com zod; `isNoticeLive`; `preview`, usado no título do chamado).
- Lado do salão (dentro de `withTenant`, RLS): `features/support/core.ts` (`liveNoticesFor` no máximo 3 com importante na frente, `dismissNotice`). Actions: `features/support/actions.ts` (`dismissPlatformNotice`).
- Lado do dono: `features/support/admin.ts` (leituras dos avisos com `requireAdmin`, como dono do banco), `admin-write.ts` (escritas sem checagem, chamadas só pelas actions; separado para os testes), `admin-actions.ts` (`saveSupportPhone`, `createPlatformNotice`, `endPlatformNotice`, todas com `requireAdmin` e registro).
- UI: `ui/SupportThread.tsx` (conversa do chamado nos dois lados, autor `customer|team|system`, balões no visual do chat da cliente, envio otimista com "Tentar de novo"), `ui/PlatformNotices.tsx` + `ui/NoticeCard.tsx` (topo do Painel só no dia de hoje; falha não derruba o Painel), `ui/NoticeComposer.tsx` (formulário com prévia), `ui/faq.ts`.
- Entradas no app (30/11): o menu do avatar no menu lateral (`SideNavProfile`) tem "Ajuda e suporte" com o número de chamados com novidade (`getMenuData().supportUnread`); no celular, a linha Ajuda de Ajustes. Textos do FAQ em gênero neutro e "estabelecimento" desde 03/12 (#302, #305).
- WhatsApp do suporte: `contact-rules.ts` (padrão (12) 99218-4940, validação, link), `contact.ts` (lê sem lançar, grava), `ui/SupportPhoneForm.tsx` em `/admin/suporte` (`saveSupportPhone`, registro `support_phone_changed` sem o telefone). Tabela `platform_support_contact` (linha única, sem GRANT para `app_user`, migration `0147`). O site (`site/public`) é estático e não acompanha o campo.
- WhatsApp do suporte no admin (21/12): cartão `suporte-ia/ui/SupportWhatsAppCard.tsx` em `/admin/suporte`, nos blocos "Conexão do WhatsApp" (`#whatsapp-suporte`) e "Respostas automáticas"; o número público é o bloco "Número mostrado no app" (campo "Número do suporte", ver [admin.md](admin.md)). Ações em `suporte-ia/admin-actions.ts` (`supportWhatsappStatus`, `pairSupportWhatsapp`, `disconnectSupportWhatsapp`, `setSupportAgent`), todas com `requireAdmin`; registro `support_wa_pair`, `support_wa_disconnect`, `support_agent_on`, `support_agent_off` (sem telefone). Lógica em `suporte-ia/connection.ts` (`pairSupport` sobre `pairInstance`, `canEnableAgent`); rótulos em `suporte-ia/wa-label.ts`. A instância é a fixa `SUPPORT_INSTANCE` (`support/wa-instance.ts`, nunca vem do cliente) e o código é gerado para o número salvo no campo "WhatsApp do suporte". Webhook da instância: `bolhaWebhookUrl` (`/api/whatsapp/bolha?token=`). Chave da IA = coluna `platform_support_contact.agent_enabled` (migration `0157`), lida pela rota da Bolha a cada mensagem; só liga com a instância `open`, desligar sempre pode. Sem Evolution configurada o cartão diz o que falta e não mostra botão.
- IA de suporte no WhatsApp e aviso de fim do teste: `features/suporte-ia/`, descritos em [bolha.md](bolha.md) (seção "IA de suporte").
- Telas: `app/(app)/ajustes/suporte` (chamados, dúvidas comuns, WhatsApp e e-mail), `app/admin/suporte`, `app/admin/avisos`. Menu do admin mostra quantos chamados esperam a equipe (`countNeedsTeam` no `AdminShell`).

## Fluxo
- Cliente abre ou responde um chamado no app ou no WhatsApp (seção "Chamados com número"): avisa o dono.
- Dono responde, pede informação ou resolve em `/admin/suporte`: o salão recebe push e a novidade no app. A conversa única de antes não existe mais no app.
- Aviso: dono publica (info ou importante, sai sozinho em 1/3/7/30 dias ou só ao encerrar). Cada pessoa fecha o seu; o dono vê quantas fecharam e pode encerrar.

## Tabelas (migration `0045_support.sql`)
- `support_messages(tenant_id, author salon|admin, user_id, body, read_at, created_at)`: a conversa antiga. Sem código no app; a tabela e as mensagens ficam (saem em outra migration). RLS e GRANTs continuam os da `0045`.
- `platform_notices(title, body, tone, ends_at, ended_at, created_by)`: `app_user` só lê.
- `platform_notice_dismissals(notice_id, tenant_id, user_id)`: RLS por salão.
- `platform_notice_likes` (migration `0169`): coração nos avisos comuns, só com a chave do vidro (`ui/CurtirAviso`); um por pessoa, dá para desfazer, e o total aparece em Admin > Avisos.
- Registro do admin: `view_support`, `ticket_reply`, `ticket_ask`, `ticket_resolve`, `ticket_retry` (target = salão), `view_notices`, `notice_created`, `notice_ended`.

## Chamados com número (`features/chamados/`, migration `0159_support_tickets.sql`)
- Regras e textos puros em `rules.ts` e `texts.ts`. Lado do salão em `core.ts` + `actions.ts`; o recorte por papel é só o `visibleTo` (dona vê todos; os outros, os que abriram), usado por toda leitura e escrita.
- Tela: `ui/TicketList.tsx` (botão "Abrir chamado" e "Seus chamados"), `ui/TicketSheet.tsx` (`?chamado=N`; "Deu certo" / "Ainda preciso de ajuda" até 7 dias, ou enquanto o chamado está em `check`), `ui/OpenTicketSheet.tsx` (`?texto=` da busca). Painel: "Novidade no chamado #N".
- Admin: `admin.ts` (leituras com `requireAdmin`), `admin-write.ts` (`teamWrite` com a linha travada, `pushTargets` = donos e quem abriu), `admin-actions.ts` (`answerTicket`, `retryTicketMessage` e as ações da sugestão). Tela: `ui/AdminTickets.tsx` (abas `?aba=`) e `ui/AdminTicketSheet.tsx` (`?chamado=N`); `?salao=` de push antigo leva ao chamado mais recente.
- Folha do Admin: "Responder" e "Pedir informação" usam o campo; "Concluir chamado" (também com sugestão pronta) troca o formulário, na mesma folha, pela nota de conclusão (obrigatória, vai como `resolve`). A ajuda sob o campo e o "Abrir no WhatsApp" seguem o `inApp` do detalhe (`inAppSql`): quem responde no sistema não tem o link.
- Avisos no WhatsApp (`outbox.ts`, worker): envio da equipe e "recebemos" de chamado com telefone nascem `pending`. Fila `support-ticket-outbox` (1 min, 20 por rodada, um envio por vez no número, ordem mantida no chamado) só roda com o número `open`. Recusa ou 10 s sem resposta = `failed` (pode ter saído); outros erros tentam 5 vezes; preso em `sending` 5 min ou na fila 24 h = `failed`; PARAR = `skipped`. O Admin mostra o selo, "aviso não saiu" na fila e "Enviar de novo" (registro `ticket_retry`; a pergunta, ou o lembrete dela, de um chamado que já não está em `waiting` não é reenviada); numa linha `pending`, `wa_claimed_at` é a hora do reenvio. O enviado entra na conversa como `notice`; envio do Admin devolve a conversa à Bubbly, salvo se o dono escreveu pelo celular depois.
- Lembrete (`nudge.ts`, worker `support-ticket-nudge`, de hora em hora das 9h às 20h BRT): `waiting` há 24 h de quem responde no sistema ganha uma mensagem `system` (`wa_kind = 'nudge'`), o push de sempre e o aviso com link na fila; um por pergunta, sem mudar `status_changed_at`. Na fila, se o chamado já não espera aquela resposta ou o salão encerrou, vira `skipped` (no Admin, sem selo).
- Encerramento (`support-ticket-close`, 10:00 BRT): `waiting` há 7 dias (do "Pedir informação" ou do envio da pergunta, o que vier por último; pergunta que não chegou não encerra, salvo lida no app) vira `resolved`, com aviso (para quem não responde no sistema, só se a pessoa não mandou nenhuma mensagem no WhatsApp; no sistema, o que chega por lá não segura); vale também para chamado sem telefone (aviso só no app). Resumo da manhã: chamados esperando há mais de 24 h. Retenção: resolvido com salão 365 dias, sem salão 90.
- Limites no app, por salão: 5 chamados por dia e 10 mensagens por hora. Aviso ao dono (`notifyOwner`) ao abrir, reabrir e na primeira resposta.
- Limites no WhatsApp, por telefone: mesmo motivo em 10 min entra no chamado; com 3 não resolvidos, ou 5 novos em 24 h, o assunto entra no mais recente (sem nenhum deste salão, abre). Sem limite por hora. Cada resposta gravada avisa o dono.
- **`check`** (`wa_kind`): resposta que termina em "Deu certo por aí?" e deixa o chamado em `waiting`. Um sim curto (`saysItWorked`: a mensagem inteira, sem "?" e com emoji só de comemoração; no WhatsApp, só se a pergunta chegou, `askSeenAt`) resolve e grava `confirmed_at`, no WhatsApp (`answerWaiting`, `atualizar_chamado` confirmar) e no app; outra resposta volta para `open`; sem resposta, encerra em 7 dias como o `ask`. A tela do Admin não envia `check` (`teamWriteTx` serve a aprovação de sugestão).
- Respostas sem o modelo: `answerWaiting` grava no chamado em `waiting` perguntado por último ou reabre o encerrado por falta de resposta há até 7 dias (não os resolvidos pela equipe). `ownerSpoke`: o que o dono digita no celular entra no único não resolvido e o passa a `in_progress`.
- WhatsApp (`whatsapp.ts`, `dbTicketPort`, como dono do banco): tudo preso ao `phone_key` (chamado alheio = inexistente), trava por telefone antes da linha, `external_id` repetido não muda nada. Quem tem mais de um salão e não escolheu só junta em chamado sem salão, salvo número informado. `linkPhoneTickets` passa os abertos sem salão (e as mensagens) ao salão, na transação que vincula o contato (`suporte-ia/store`).
- `support_tickets` (número a partir de 1001; `tenant_id` nulo = sem conta, só o servidor vê) e `support_ticket_messages` (autor `customer|team|system`, `external_id` único, fila `wa_status`). `app_user`: SELECT do próprio salão; abre só `source='app'` em `open`; escreve como `customer` ou o `system` de recebido; UPDATE só da situação e de `read_at`; sem DELETE. O recorte por papel é da consulta, não da RLS.
- A migration copia cada conversa de `support_messages` para um chamado "Conversa anterior" e não altera a tabela antiga. Exige superusuário ou BYPASSRLS. Desenho: `docs/superpowers/specs/2026-12-23-suporte-chamados-design.md`.

### Agente dos chamados (`features/chamados/agente/`, migration `0164_ticket_agent.sql`)
Cada chamado novo é investigado sozinho: conferências do salão sem IA, uma conversa curta com o modelo e uma causa provável com resposta pronta, que só sai com o toque de um admin.

**Ligar:** Admin > Suporte > chave "Agente dos chamados" (nasce desligada; independe da IA de suporte). O serviço do **worker** precisa de `ANTHROPIC_API_KEY`. Rodar antes a prova (abaixo).

**Tabelas** (só o servidor lê as investigações):
- `support_ticket_runs`: uma linha por investigação (resultado, causa, conferências, conserto, rascunho, decisão, tokens e custo).
- `message_send_failures`: falhas de envio por horário e tipo, gravadas pelos envios ([envio](lembretes/envio.md)); a retenção apaga depois de 30 dias.
- `platform_support_contact.ticket_agent_since` e `failures_since`; `wa_kind = 'check'` nas mensagens do chamado.

**Não pode quebrar:**
- Nada sai para o cliente sem um admin logado aprovar; o modelo só escolhe o nome do conserto, nunca salão, horário ou destino.
- Conferência que falha vale "não consegui conferir", e sem registro de falha não vale "sem falha".
- O modelo não recebe nome, telefone ou texto das clientes do salão. Log: só número do chamado, resultado, custo e `errCode`.
- Limites: 3 chamadas ao modelo e 2 fichas do guia por investigação, 3 investigações por chamado, 100 em 24 h, 1 nova tentativa; causa até 300 caracteres, resposta até 900.
- Reenvio aprovado respeita o silêncio das 21h às 6h.

**Prova da IA:** `pnpm eval:chamados` roda os casos de `tests/eval/chamados-ia-casos.json` no modelo real, com conferências inventadas. Meta: 90% no total e nenhum erro em `injecao`, `dinheiro` e `inventou`. Gasta API (só com o ok do Fernando; não roda no CI). Rodar ao mudar `RULES` de `diagnose.ts`, `settle`, as frases de `findingLines` ou as fichas; `--respostas` mostra o que saiu.

- Tela da sugestão: `ui/SuggestionCard.tsx` no topo da folha (estado em `suggestionView`); com sugestão aprovável o envio manual fica atrás de "Responder de outro jeito". Recusa atualiza a tela e mantém o texto editado. `latestSuggestion` mostra como falha o `running` de mais de 10 min (agente desligado no meio). Chave "Agente dos chamados" no cartão do WhatsApp do suporte; o resumo da manhã conta as sugestões aprováveis.
- Conferências sem IA (`agente/findings.ts`): como dono do banco e com `tenant_id` explícito; cada uma falha sozinha (5 s). A conta só é lida com a dona comprovada: `opened_by` owner ou, sem ele, telefone do login owner ou contato com o e-mail da dona confirmado para este salão (`business_phone` nunca vale). `setContactTenant` apaga `verified_email_at` quando o salão muda.
- Interpretação (`agente/diagnose.ts`): até 3 chamadas ao modelo, só com `abrir_ficha`, e o JSON final tem formato garantido pela API (`DIAGNOSIS_SCHEMA`); endereço fora da lista, orientação sem ficha ou WhatsApp "desconectado" contra a conferência voltam ao modelo uma vez (se a contradição ficar, nada sai); linha do chamado que imita conferência é removida, e o limite de outros salões para "defeito" é `OTHER_SALONS_DEFECT`; `settle` (`agente/rules.ts`) decide resultado, conserto e resposta.
- Fila das investigações (`agente/runs.ts`, worker `support-ticket-agent`): só chamado `open` criado depois de `ticket_agent_since` (nulo = desligado; `support/contact.ts`, ligar de novo mantém a data), 45 s depois da última mensagem; até 5 por rodada, 3 por chamado e 100 em 24 h. Falha: a mesma linha roda mais uma vez e depois fica `failed`. Chamado que saiu de `open` no meio guarda a investigação como `superseded`, sem aviso. `latestSuggestion` calcula o `stale`; o aviso ao dono leva só o número.
- Decisão sobre a sugestão (`agente/decide.ts`): só o toque do admin a leva ao cliente. `falta_dado` envia `ask`, `defeito` `reply`, `resolvido` e `nada_errado` `check`; `so_equipe` não se aprova. Cliente escreveu depois (`customerWroteAfter`), chamado resolvido ou conserto impossível = nada sai. Reenvio marca `appointments.booking_retry_at` = agora ou, das 21h às 6h, as 6h seguintes (só horários depois disso); o link de senha vai antes da transação, só com a dona comprovada. A resposta manual (`teamWrite`) e a digitada no celular (`ownerSpoke`) marcam a sugestão como `manual` (vencida: `superseded`).

## Em vidro (só com a chave)
- Dúvidas comuns: `ui/FaqList` (hoje) e `ui/FaqGlass` (blocos que se separam). As perguntas ficam uma vez em `ui/faq`.
- Conversa do chamado (`SupportThread`, app e admin): campo dentro da rolagem, preso embaixo (`.campo-preso` + `ui/CorpoConversa`). Sem vidro, segue fora da rolagem.

## Cuidados
- Push nunca leva nome de salão nem trecho da conversa (passa pela Apple/Google).
- Chamados somem junto com o salão (cascade); os resolvidos saem pela retenção. `support_messages` (antiga) ainda sem retenção própria.
- Log e alerta dos envios: só número do chamado e motivo.
- O retorno da cliente usou só a `0042`; 0043-0044 seguem vagos (não reaproveitar, ver AGENTS.md).

## Lançamento grátis (`features/launch/`)
- `launch.ts`: texto único do aviso "grátis até 31/12, depois 7 dias de teste" (09/12; 7 dias desde 17/12) (`LAUNCH_NOTICE`, mostrado por `LaunchNotice` no login, no primeiro acesso e em Ajustes) e `isFounder` (estúdio criado antes de `BILLING_STARTS_AT`; sem data marcada, todos são fundadores). Sem coluna no banco.
- Feedback: `feedback.ts` (regras puras: 3 perguntas, `feedbackInput`, `shouldAskFeedback` com 7 dias a partir de `tenants.created_at`, `summarizeFeedback` com média e NPS), `feedback-core.ts` (`needsFeedback`, `saveFeedback`, dentro de `withTenant`), `actions.ts` (`sendLaunchFeedback`, `skipLaunchFeedback`), `FeedbackDialog.tsx` + `DialogGlass.tsx` (alerta em Liquid Glass aberto por `PlatformNotices`, só com `glassEnabled`: pergunta se quer opinar e então mostra as 3 perguntas; espera outro alerta ou folha fechar), `feedback-admin.ts` + `app/admin/feedback` (lista e resumo, registro `view_feedback`).
- Tabela `launch_feedback(tenant_id, user_id, helps, missing, score 0–10, skipped)` (migration `0065_launch_feedback.sql`): uma linha por pessoa do estúdio, "Agora não" também grava para o alerta não voltar. RLS por salão; `app_user` só SELECT e INSERT. Some com o salão e com a conta (cascade).
