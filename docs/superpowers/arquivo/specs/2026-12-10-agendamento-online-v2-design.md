# Agendamento online v2 (link /s/<nome>) · design

Data: 10/12/2026 · Thread "Melhorar UX do agendamento online" · Prancha aprovada pelo Fernando em 10/12 ("Aprovado pode implementar"):
`/mnt/project-files/agendamento-online-ux/prancha-agendamento-online.html` (cópia em `docs/superpowers/arquivo/specs/assets/2026-12-10-agendamento-online-v2.png`).

## Por quê
O link público (PR #419) funciona, mas: pede o código do WhatsApp toda vez, o cliente não vê nada do que já fez, quem quer pagar adiantado não consegue, serviço com sinal manda chamar no WhatsApp, o período é fixo em 14 dias e a lista de espera só aparece quando não há vaga e só avisa a dona. A tela de Ajustes é um cartão cru, sem chave nem ícone.

## Objetivos
1. **Ajustes:** cartão com quadradinho (ícone novo `calLink`) e **chave** de ligar/desligar no próprio cartão; link com Compartilhar/Copiar; cartão "Como funciona" com resumo em linhas e Editar (folha).
2. **Folha "Como funciona"** com títulos de quadradinho: Quando o horário vale (Na hora | Espera meu ok); Agenda aberta para os próximos (7 | 14 | 30 dias); Pagamento pelo link (chave "Deixar pagar tudo adiantado", só com "Na hora"; sem Mercado Pago vira "Conectar Mercado Pago"); Fila de espera (chave); Serviços no link. O endereço (slug) continua editável na folha.
3. **Lembrar o celular:** depois do código, "Lembrar neste celular" (marcado) grava um cookie httpOnly de 180 dias para aquele link; nas próximas visitas não pede código. "Não é você?" esquece o aparelho.
4. **Início do cliente lembrado:** "Olá, <primeiro nome>", próximo horário (destaque roxo), 2 últimas visitas com "Repetir" (pré-escolhe o serviço) e "Ver todas (N)".
5. **Pagar adiantado** (só "Na hora" + Mercado Pago ativo): no Confirmar, "Como quer pagar?" com No atendimento | Tudo agora; serviço com sinal: Sinal agora | Tudo agora (sem "No atendimento"). Pagar abre a página `/p/<token>` que já existe; o horário fica reservado 30 min; sem pagamento ele é cancelado sozinho e volta a ficar livre.
6. **Aprovar com pagamento** ("Espera meu ok"): Aprovar no sino abre folha "Pedir pagamento?" Não pedir | Sinal (valor sugerido, editável) | Valor total. Com sinal/total o horário fica "Reservado · aguardando pagamento" (fluxo existente) e a mensagem de agendamento leva o link (já é o que `sendBookingNow` faz quando há sinal pedido no Mercado Pago).
7. **Período livre** configurável: 7, 14 (padrão) ou 30 dias, valendo para a página, os horários, o agendar e o convite da fila.
8. **Fila de espera integrada:** com a chave ligada, o cartão "Não achou um bom horário?" aparece sempre no passo do dia (hoje só sem vaga). Quando abre um horário que serve a alguém da fila, além do aviso à dona (existente), até 5 pessoas da fila recebem no WhatsApp: "Abriu um horário de X na quinta, 11/12, às 14:00. Quer? Garanta aqui: <link>". O link abre a página já no horário; quem confirmar primeiro leva; se já foi pego, mostra "Esse horário já foi pego" e os outros horários.
9. Títulos da página pública com quadradinho no estilo dos cartões (`TileTitle`).

## Não objetivos
Cancelar/remarcar pelo link; escolher profissional (onda 3); pagar no "Espera meu ok" antes do aceite; cobrança de sinal por chave Pix própria no link (só Mercado Pago); mudar o texto do convite da dona.

## Anti-objetivos
- Histórico visível só com o número digitado (sem código/aparelho lembrado): vazamento de dados de terceiros.
- Horário preso indefinidamente por quem não pagou.
- Mensagem automática em massa: convite da fila no máximo 1 por pessoa a cada 24 h e 5 por horário; respeita SAIR.

## Restrições
Regras do AGENTS.md (vaul, `Icon.tsx`, catálogo de erros, `withTenant`, fonte >= 16 px nos campos, visual leve). Sistema só informa no WhatsApp. Migration nova **0132** (0131 é da Meta, PR #420); só colunas aditivas e uma tabela com RLS. Página pública nunca devolve dado de outro cliente.

## Abordagens consideradas
- **Lembrar o celular:** (A, escolhida) cookie por aparelho com token aleatório, hash no banco, 180 dias; (B) confiar no número sem código: rejeitada (qualquer um vê o histórico de outro); (C) login com senha: atrito demais.
- **Pagar adiantado:** (A, escolhida) reaproveitar `depositRequestedCents` + `openCharge` + `/p/<token>` com validade de 30 min e liberar sozinho no worker; (B) nova cobrança separada do agendamento: duplicaria o webhook e a confirmação.
- **Fila:** (A, escolhida) reaproveitar `matchWaitlist`/`notifyWaitlist` (que já acham o horário e gravam `waitlist_offers`) e mandar o convite por WhatsApp com link de horário pré-escolhido, sem token novo (horário livre já é público); (B) reservar o horário para uma pessoa por vez: mais justo, mas lento e complexo para o salão pequeno.

## Desenho

### Dados (0132_public_booking_v2.sql)
- `tenants.public_window_days smallint not null default 14 check in (7,14,30)`
- `tenants.public_pay_full boolean not null default false`
- `tenants.public_waitlist_on boolean not null default true` (mantém o comportamento atual)
- GRANT UPDATE dessas três para `app_user`.
- `appointments.public_hold_until timestamptz` (reserva do link aguardando pagamento; null = nada)
- `waitlist_entries.invited_at timestamptz` (último convite por WhatsApp)
- Tabela `public_booking_devices(id uuid pk, tenant_id fk cascade, phone_e164 text, token_hash text unique, expires_at timestamptz, last_used_at timestamptz, created_at)`, índice `(tenant_id, phone_e164)`, RLS `tenant_isolation` igual à `public_booking_codes`, GRANT SELECT/INSERT/UPDATE(last_used_at, expires_at)/DELETE.

### Identidade do cliente (`features/public-booking/identity.ts`)
- `verifyCode(..., { remember })` devolve também `deviceToken` quando `remember`; a action grava o cookie `bb_s_<slug>` (httpOnly, secure, sameSite=lax, path `/s/<slug>`, 180 dias).
- `deviceIdentity(tx, tenantId, token, now)` → `{ phone } | null` (hash, não vencido; atualiza `last_used_at`).
- `bookPublic`/`joinWaitlistPublic` aceitam `{ ticket } | { device }`: o resolvedor devolve o telefone (ticket é gasto; device não).
- `forgetDevice` apaga a linha e o cookie.

### Início do cliente (`features/public-booking/home.ts`)
`loadClientHome(tx, phone, now)` → `{ firstName, next: {date,time,service}|null, visits: {date, service, serviceId, priceCents}[] (2), total }`. Só serviços; sem ids de agendamento. Só via device.

### Pagamento no link
- `bookPublic` recebe `pay: "local" | "deposit" | "full"`. Permitido: `local` só em serviço sem sinal; `deposit` só em serviço com sinal; `full` só com `public_pay_full`. `deposit`/`full` exigem `needs_ok=false`, `deposit_mode='mercadopago'` e conta ativa (`mpEnabled`/`activeAccount`), senão `NEEDS_WHATSAPP` (sinal) ou `VALIDATION`.
- Sinal = `round(price * tenants.deposit_pct / 100)`; total = `price` (do agendamento gravado).
- Grava `status=pending_confirmation`, `deposit_requested_cents`, `public_hold_until=now+30min`; abre a cobrança com `openCharge(tx, id, now, { maxExpiry: hold })` e devolve `payUrl`. A tela leva a `/p/<token>`.
- Enquanto `public_hold_until` não é nulo: `sendBookingNow` não manda o agendamento (a confirmação do pagamento já avisa e confirma). Pago (`applyProviderPayment` confirma): zerar `public_hold_until`.
- Worker (fila de pagamentos, a cada 5 min): `releaseExpiredHolds(now)` cancela (`setStatus` cancelado, sem aviso) os horários com `public_hold_until <= now`, ainda `pending_confirmation` e sinal não pago; push à dona "Ana não pagou, o horário de quinta 14h ficou livre".
- Serviço com sinal passa a aparecer com horários quando o link aceita pagamento online; sem isso segue "Chame no WhatsApp".

### Aprovar com pagamento
`approvePublicBooking(tx, id, pay)` com `pay: { kind: "none" } | { kind: "deposit", cents } | { kind: "full" }`. Com pagamento: `deposit_requested_cents`, status fica `pending_confirmation`, `awaiting_owner=false`; sem: `confirmed`. Depois, `sendBookingNow` (leva o link quando há sinal pedido no Mercado Pago). Pix próprio (sem MP): o texto usa a chave Pix, como hoje.

### Fila automática
Em `notifyWaitlist`, depois do push: se `public_booking_on && public_waitlist_on && slug`, para cada horário novo dentro de `public_window_days`, convida até 5 entradas `source` qualquer, com `invited_at` nulo ou > 24 h atrás, cliente com telefone e sem SAIR, pelo WhatsApp do estabelecimento (porta `messagingForInstance` + `recordMessage`). Marca `invited_at`. Link: `/s/<slug>?servico=<id>&dia=<YYYY-MM-DD>&hora=<HH:MM>`.

### Telas
- `ajustes/agendamento`: `OnlineCard` (chave liga/desliga por `togglePublicBookingAction`; desligado sem WhatsApp mostra "Conectar o WhatsApp") + `HowCard` (resumo) + `SettingsSheet` reorganizada.
- `/s/[slug]`: `page.tsx` lê o cookie e manda `home` ao `BookingFlow`; parâmetros `servico/dia/hora` pré-escolhem; passos com `TileTitle`; passo Confirmar com pagamento; "Lembrar neste celular".
- Sino: Aprovar abre `ApproveSheet` (vaul) com as 3 opções.

## Fica para o construtor
Nome exato dos componentes, divisão de arquivos dentro de `features/public-booking`, texto final do push de horário liberado, e se `HowCard` é um componente próprio ou parte do `SettingsSheet`.
