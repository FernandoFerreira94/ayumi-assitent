# Agendamento online (link público /s/<nome>)

Atualizado em 10/12/2026 (onda 2 PR 2.2, Tasks 6 a 10, e v2 do agendamento online). Planos: `docs/superpowers/plans/2026-12-08-onda2-lacunas-minha-agenda.md` e a v2, desenho em `docs/superpowers/arquivo/specs/2026-12-10-agendamento-online-v2-design.md`.

**Finalidade:** o cliente marca sozinho pelo link do estabelecimento, sem login. Na v2 o celular fica lembrado (180 dias), o cliente vê o próprio histórico, remarca, troca o serviço, pede cancelamento e vê os dados do salão, paga sinal ou valor total pelo Mercado Pago do estabelecimento (reserva de 30 min) ou no Pix próprio dele, com comprovante (reserva de até 2 h), e entra na fila de espera. Sem meio de receber, serviço com sinal manda chamar no WhatsApp. Entregue primeiro para o Individual; sem trava por plano.

## Onde está cada assunto

| Vai mexer em… | Abra |
|---|---|
| página /s/<nome>, celular lembrado, início do cliente, ações no horário, "Sobre o salão" | [página pública](agendamento-online/pagina-publica.md) |
| escolher o profissional, "Sem preferência" | [página pública](agendamento-online/pagina-publica.md#escolher-o-profissional) |
| código, confirmar, lista, aprovar ou recusar | [confirmar e aprovar](agendamento-online/confirmar-e-aprovar.md) |
| endereço do link e ajustes | [ajustes](agendamento-online/ajustes.md) |
| pagamento adiantado pelo link | [pagar adiantado](agendamento-online/pagar-adiantado.md) |

## Regras que não podem quebrar

- A página pública nunca devolve nome de cliente nem id de agendamento.
- Textos neutros ("o cliente", "estabelecimento"); nunca citar o nome do fundador.
- O token do celular lembrado vai só em cookie httpOnly, nunca ao JavaScript nem à resposta; em produção o código só sai pelo WhatsApp real ([página pública](agendamento-online/pagina-publica.md)).

## Estado e Redeploy (v2)
- Migrations: `0130_public_booking.sql` (base) e `0132_public_booking_v2.sql` (v2: `tenants.public_window_days` 7/14/30, `public_pay_full`, `public_waitlist_on`; `appointments.public_hold_until`; `waitlist_entries.invited_at`; tabela `public_booking_devices`, RLS por tenant, só hash do token). Aplicar as duas antes de ligar o link a qualquer estabelecimento (nenhuma está em produção ainda).
- **Redeploy de web e worker:** o worker mudou (`releaseExpiredHolds` na fila de pagamentos, `charges.ts`) e a web muda página, ações e cookie. Subir os dois juntos.
- Convite pelo WhatsApp (avisar quem está na fila de que abriu horário) NÃO é desta entrega: é feito pela entrega "lista de espera e respostas WhatsApp". Aqui só existe o lado do link: `/s/<nome>` aceita `?servico=<id>&dia=YYYY-MM-DD&hora=HH:MM` para esse convite (`invited_at` já existe na `0132`, sem uso aqui).
- Limpeza: `createDevice` apaga os aparelhos vencidos do estabelecimento antes de gravar o novo (a tabela não cresce sem fim).

- Migration `0166_public_deposit.sql` (`tenants.public_deposit`, sinal geral). Aplicar no deploy; web e worker publicados juntos (a reserva por Pix muda o worker).

## Ações no horário
- Migration `0161_link_request.sql` (`appointments.link_request_at`): entra no deploy e precisa do OK do Fernando; web e worker publicados juntos. Regras em [página pública](agendamento-online/pagina-publica.md).
- O navegador nunca manda nem recebe id de agendamento; endereço completo só para cliente identificado.

## Cuidados
- A página pública nunca devolve nome de cliente nem id de agendamento (teste `tests/db/public-booking-read.test.ts`).
- Textos neutros ("o cliente", "estabelecimento"); nunca citar o nome do fundador.
- Testes: `tests/unit/public-slug.test.ts`, `tests/db/public-booking-read.test.ts`.
- No celular, conteúdo largo alarga o `innerWidth` junto: no e2e, medir rolagem lateral contra `page.viewportSize().width`. O vidro desenha além da peça; a caixa de fora corta com `overflow-x: clip` (`.ao-pagina`, `PixStep`).

## Privacidade
- Parágrafo "Agendamento pelo link público" na seção 2 de `site/public/privacidade.html` (telefone, nome, aniversário opcional, código de 6 dígitos pelo WhatsApp do estabelecimento válido por 10 min, só hash do código e das chaves de limite, confirmação pelo WhatsApp, pedir para parar as mensagens; códigos antigos apagados após 1 dia). Texto aprovado aguardando o OK do Fernando; cópia em `.superpowers/sdd/2026-12-08-onda2-lacunas-minha-agenda/privacidade-texto.md`.
- v2: segundo parágrafo da mesma seção: celular lembrado (cookie httpOnly de 180 dias com só um código aleatório; o banco guarda o hash; "Não é você?" apaga), histórico só no aparelho confirmado e pagamento pelo Mercado Pago do próprio estabelecimento (a Bubbly não vê dados do cartão).
- Na `public_booking_codes` o telefone fica em claro (`phone_e164`, isolado por RLS do estabelecimento); só o código e as chaves de `public_booking_attempts` são hash.

## Pendências conhecidas
- `services.deposit_required` ainda não tem chave na tela de serviços: só o banco/teste liga (o sinal online da v2 usa `deposit_pct`/`payOptions`, ver "Pagar adiantado").
- `/s/<nome>` inexistente ou desligado responde HTTP 200 com `noindex` (como `/c/`), não 404 de verdade.
- Lista de espera não tem profissional: os horários que abrem são os do primeiro da equipe (`waitlist/match.ts`).

## WhatsApp conectado e código de confirmação

Ligar o link, pedir o código e agendar exigem WhatsApp conectado pela regra única `messaging/provider.waConnectedSql` (Evolution, Meta ou Gupshup); `tenantBySlug` expõe só o sim ou não (`whatsappConnected`). O código sai por `sendNotice` com o modelo `codigo`; sem saldo de mensagens a página recebe `WHATSAPP_OFF`.

## Consentimento de WhatsApp (16/12)

Agendar pelo link registra o consentimento da cliente para os avisos (`features/public-booking/book.ts`); a data já gravada não muda. Teste: `tests/db/public-book.test.ts`.
