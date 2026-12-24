# Suporte e avisos do dono

Atualizado em 23/12/2026 (chamados com número).

**Em linguagem simples:** é o canal de ajuda, no app e no WhatsApp de suporte. A profissional abre um chamado com número, acompanha a situação e recebe a resposta no celular; o Bubbly também publica avisos que aparecem no Painel de todo mundo e pergunta, depois de uma semana, o que está achando.

**Finalidade:** o salão abre chamados com o dono do produto no app (Ajustes > Ajuda e suporte) ou pelo WhatsApp de suporte (com a IA ligada) e o dono publica avisos que aparecem como cartão no Painel de todos os salões.

## Arquivos
- Regras puras: `features/support/rules.ts` (`supportBody` limpa e limita a 2000; `noticeInput` com zod; `isNoticeLive`; `preview`, usado no título do chamado).
- Lado do salão (dentro de `withTenant`, RLS): `features/support/core.ts` (`liveNoticesFor` no máximo 3 com importante na frente, `dismissNotice`). Actions: `features/support/actions.ts` (`dismissPlatformNotice`).
- Lado do dono: `features/support/admin.ts` (leituras dos avisos com `requireAdmin`, como dono do banco), `admin-write.ts` (escritas sem checagem, chamadas só pelas actions; separado para os testes), `admin-actions.ts` (`saveSupportPhone`, `createPlatformNotice`, `endPlatformNotice`, todas com `requireAdmin` e registro).
- UI: `ui/SupportThread.tsx` (conversa do chamado nos dois lados, autor `customer|team|system`, balões no visual do chat da cliente, envio otimista com "Tentar de novo"), `ui/PlatformNotices.tsx` + `ui/NoticeCard.tsx` (topo do Painel só no dia de hoje; falha não derruba o Painel), `ui/NoticeComposer.tsx` (formulário com prévia), `ui/faq.ts`.
- Entradas no app (30/11): o menu do avatar no menu lateral (`SideNavProfile`) tem "Ajuda e suporte" com o número de chamados com novidade (`getMenuData().supportUnread`); no celular, a linha Ajuda de Ajustes. Textos do FAQ em gênero neutro e "estabelecimento" desde 03/12 (#302, #305).
- WhatsApp do suporte: `contact-rules.ts` (padrão (12) 99218-4940, validação, link), `contact.ts` (lê sem lançar, grava), `ui/SupportPhoneForm.tsx` em `/admin/suporte` (`saveSupportPhone`, registro `support_phone_changed` sem o telefone). Tabela `platform_support_contact` (linha única, sem GRANT para `app_user`, migration `0147`). O site (`site/public`) é estático e não acompanha o campo.
- WhatsApp do suporte no admin (21/12): cartão `suporte-ia/ui/SupportWhatsAppCard.tsx` em `/admin/suporte`, acima do campo do número. Ações em `suporte-ia/admin-actions.ts` (`supportWhatsappStatus`, `pairSupportWhatsapp`, `disconnectSupportWhatsapp`, `setSupportAgent`), todas com `requireAdmin`; registro `support_wa_pair`, `support_wa_disconnect`, `support_agent_on`, `support_agent_off` (sem telefone). Lógica em `suporte-ia/connection.ts` (`pairSupport` sobre `pairInstance`, `canEnableAgent`); rótulos em `suporte-ia/wa-label.ts`. A instância é a fixa `SUPPORT_INSTANCE` (`support/wa-instance.ts`, nunca vem do cliente) e o código é gerado para o número salvo no campo "WhatsApp do suporte". Webhook da instância: `bolhaWebhookUrl` (`/api/whatsapp/bolha?token=`). Chave da IA = coluna `platform_support_contact.agent_enabled` (migration `0157`), lida pela rota da Bolha a cada mensagem; só liga com a instância `open`, desligar sempre pode. Sem Evolution configurada o cartão diz o que falta e não mostra botão.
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
- Registro do admin: `view_support`, `ticket_reply`, `ticket_ask`, `ticket_resolve`, `ticket_retry` (target = salão), `view_notices`, `notice_created`, `notice_ended`.

## Chamados com número (`features/chamados/`, migration `0159_support_tickets.sql`)
- Regras e textos puros em `rules.ts` e `texts.ts`. Lado do salão em `core.ts` + `actions.ts`; o recorte por papel é só o `visibleTo` (dona vê todos; os outros, os que abriram), usado por toda leitura e escrita.
- Tela: `ui/TicketList.tsx` (botão "Abrir chamado" e "Seus chamados"), `ui/TicketSheet.tsx` (`?chamado=N`; "Deu certo" / "Ainda preciso de ajuda" até 7 dias, ou enquanto o chamado está em `check`), `ui/OpenTicketSheet.tsx` (`?texto=` da busca). Painel: "Novidade no chamado #N".
- Admin: `admin.ts` (leituras com `requireAdmin`), `admin-write.ts` (`teamWrite` com a linha travada, `pushTargets` = donos e quem abriu), `admin-actions.ts` (`answerTicket`, `retryTicketMessage`). Tela: `ui/AdminTickets.tsx` (abas `?aba=`) e `ui/AdminTicketSheet.tsx` (`?chamado=N`); `?salao=` de push antigo leva ao chamado mais recente.
- Avisos no WhatsApp (`outbox.ts`, worker): envio da equipe e "recebemos" de chamado com telefone nascem `pending`. Fila `support-ticket-outbox` (1 min, 20 por rodada, um envio por vez no número, ordem mantida no chamado) só roda com o número `open`. Recusa ou 10 s sem resposta = `failed` (pode ter saído); outros erros tentam 5 vezes; preso em `sending` 5 min ou na fila 24 h = `failed`; PARAR = `skipped`. O Admin mostra o selo, "aviso não saiu" na fila e "Enviar de novo" (registro `ticket_retry`; a pergunta de um chamado que já não está em `waiting` não é reenviada); numa linha `pending`, `wa_claimed_at` é a hora do reenvio. O enviado entra na conversa como `notice`; envio do Admin devolve a conversa à Bubbly, salvo se o dono escreveu pelo celular depois.
- Encerramento (`support-ticket-close`, 10:00 BRT): `waiting` há 7 dias (do "Pedir informação" ou do envio da pergunta, o que vier por último; pergunta que não chegou não encerra, salvo lida no app) sem mensagem da pessoa vira `resolved`, com aviso; vale também para chamado sem telefone (aviso só no app). Resumo da manhã: chamados esperando há mais de 24 h. Retenção: resolvido com salão 365 dias, sem salão 90.
- Limites no app, por salão: 5 chamados por dia e 10 mensagens por hora. Aviso ao dono (`notifyOwner`) ao abrir, reabrir e na primeira resposta.
- Limites no WhatsApp, por telefone: mesmo motivo em 10 min entra no chamado; com 3 não resolvidos, ou 5 novos em 24 h, o assunto entra no mais recente (sem nenhum deste salão, abre). Sem limite por hora. Cada resposta gravada avisa o dono.
- **`check`** (`wa_kind`): resposta que termina em "Deu certo por aí?" e deixa o chamado em `waiting`. Um sim curto (`saysItWorked`: a mensagem inteira, sem "?" e com emoji só de comemoração; no WhatsApp, só se a pergunta chegou, `askSeenAt`) resolve e grava `confirmed_at`, no WhatsApp (`answerWaiting`, `atualizar_chamado` confirmar) e no app; outra resposta volta para `open`; sem resposta, encerra em 7 dias como o `ask`. A tela do Admin não envia `check` (`teamWriteTx` serve a aprovação de sugestão).
- Respostas sem o modelo: `answerWaiting` grava no chamado em `waiting` perguntado por último ou reabre o encerrado por falta de resposta há até 7 dias (não os resolvidos pela equipe). `ownerSpoke`: o que o dono digita no celular entra no único não resolvido e o passa a `in_progress`.
- WhatsApp (`whatsapp.ts`, `dbTicketPort`, como dono do banco): tudo preso ao `phone_key` (chamado alheio = inexistente), trava por telefone antes da linha, `external_id` repetido não muda nada. Quem tem mais de um salão e não escolheu só junta em chamado sem salão, salvo número informado. `linkPhoneTickets` passa os abertos sem salão (e as mensagens) ao salão, na transação que vincula o contato (`suporte-ia/store`).
- `support_tickets` (número a partir de 1001; `tenant_id` nulo = sem conta, só o servidor vê) e `support_ticket_messages` (autor `customer|team|system`, `external_id` único, fila `wa_status`). `app_user`: SELECT do próprio salão; abre só `source='app'` em `open`; escreve como `customer` ou o `system` de recebido; UPDATE só da situação e de `read_at`; sem DELETE. O recorte por papel é da consulta, não da RLS.
- A migration copia cada conversa de `support_messages` para um chamado "Conversa anterior" e não altera a tabela antiga. Exige superusuário ou BYPASSRLS. Desenho: `docs/superpowers/specs/2026-12-23-suporte-chamados-design.md`.

- Agente dos chamados, conferências sem IA (`agente/findings.ts`, ainda sem chamador): como dono do banco e com `tenant_id` explícito; cada uma falha sozinha (5 s). A conta só é lida com a dona comprovada: `opened_by` owner ou, sem ele, telefone do login owner ou contato com o e-mail da dona confirmado para este salão (`business_phone` nunca vale). `setContactTenant` apaga `verified_email_at` quando o salão muda.
- Interpretação (`agente/diagnose.ts`, ainda sem chamador): até 3 chamadas ao modelo, só com `abrir_ficha`; `settle` (`agente/rules.ts`) decide resultado, conserto e resposta.

## Cuidados
- Push nunca leva nome de salão nem trecho da conversa (passa pela Apple/Google).
- Chamados somem junto com o salão (cascade); os resolvidos saem pela retenção. `support_messages` (antiga) ainda sem retenção própria.
- Log e alerta dos envios: só número do chamado e motivo.
- O retorno da cliente usou só a `0042`; 0043-0044 seguem vagos (não reaproveitar, ver AGENTS.md).

## Lançamento grátis (`features/launch/`)
- `launch.ts`: texto único do aviso "grátis até 31/12, depois 7 dias de teste" (09/12; 7 dias desde 17/12) (`LAUNCH_NOTICE`, mostrado por `LaunchNotice` no login, no primeiro acesso e em Ajustes) e `isFounder` (estúdio criado antes de `BILLING_STARTS_AT`; sem data marcada, todos são fundadores). Sem coluna no banco.
- Feedback: `feedback.ts` (regras puras: 3 perguntas, `feedbackInput`, `shouldAskFeedback` com 7 dias a partir de `tenants.created_at`, `summarizeFeedback` com média e NPS), `feedback-core.ts` (`needsFeedback`, `saveFeedback`, dentro de `withTenant`), `actions.ts` (`sendLaunchFeedback`, `skipLaunchFeedback`), `FeedbackCard.tsx` (mostrado por `PlatformNotices` no topo do Painel), `feedback-admin.ts` + `app/admin/feedback` (lista e resumo, registro `view_feedback`).
- Tabela `launch_feedback(tenant_id, user_id, helps, missing, score 0–10, skipped)` (migration `0065_launch_feedback.sql`): uma linha por pessoa do estúdio, "Agora não" também grava para o cartão não voltar. RLS por salão; `app_user` só SELECT e INSERT. Some com o salão e com a conta (cascade).
