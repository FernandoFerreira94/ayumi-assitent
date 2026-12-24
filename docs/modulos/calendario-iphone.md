# Calendário do iPhone (link assinado ICS + leitura do iCloud)

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** é a ponte entre o Bubbly e o Calendário do iPhone. A profissional pode ver os agendamentos no iPhone por um link que o próprio iPhone atualiza, e também trazer os compromissos do calendário dela para o Bubbly, que passam a ocupar o horário. Nada disso altera o calendário original.

**Duas direções, cada uma liga separado** (Ajustes > Calendários, interruptor que abre o sheet):
1. **iPhone → app (PR eventos externos, 13/11):** lê um calendário do iCloud com "Calendário Público" ligado (link `webcal://pXX-caldav.icloud.com/published/...`, só leitura). Os eventos entram como `blocks.source='icloud'` (cinza, ocupam horário). Título com nome de cliente cadastrada mostra "Parece um atendimento" + **Transformar em agendamento**.
2. **app → iPhone (#115):** o link assinado abaixo.

**Finalidade (direção 2):** mostrar os agendamentos no app Calendário do iPhone para quem usa só iCloud. Funciona por um link `webcal://` assinado, só de leitura, que o iOS atualiza sozinho (de 15 min a 1 h, quem decide é o iOS). Quem usa Google já vê pelo Google Agenda, e o sheet avisa para não usar os dois, senão os eventos aparecem duplicados.

## Arquivos

- `features/calendar-feed/ics.ts`: `buildIcs`, `eventTitle`, `escapeText` (tira caractere de controle), `calNameText`, `foldLine` (RFC 5545, sem dependência). Horários em UTC (`Z`), sem VTIMEZONE; sem LAST-MODIFIED (não temos `updated_at`).
- `token.ts`: `newToken` (32 bytes base64url), `hashToken` (SHA-256), `isTokenShape`.
- `server.ts`: `professionalByTokenHash` (como dono do banco, sem estúdio ativo; `professionals` tem FORCE RLS, então depende de o papel de conexão ignorar RLS, como retenção e exclusão de conta), `feedIcs` (via `withTenant`; janela de 30 dias atrás a 180 à frente; só a profissional do link e os bloqueios do salão todo; com 2+ profissionais o nome do calendário leva o nome dela), `markCalendarFetched(professionalId)` e `calendarSettings` (estado do link para as telas).
- `actions.ts`: `createCalendarLink` (gera ou troca e devolve a URL só nessa hora), `disableCalendarLink`, `setCalendarHideNames`, `calendarLinkStatus`; todas na profissional do login (`calendarProfessionalId`), gravando em `professionals`.
- Rota `app/api/calendar/[token]/route.ts` (aceita `<token>.ics`; dá 404 igual para inválido, trocado ou desligado; `no-store`, `noindex`; nunca loga o token).
- UI: `IphoneCalendarCard.tsx` (`/ajustes/calendarios#iphone`), sheet vaul com **abas por direção** ("Trazer do iPhone" = direção 1, "Ver no iPhone" = direção 2; ponto verde = ligada). Abre na aba ligada; sem nada ligado, em "Trazer do iPhone". Cada aba: desenho de origem → destino (`Flow`), passos curtos coloridos (`Steps`: feito verde, agora roxo) e um botão principal por estado. Direção 2: "Criar link" → "Adicionar ao iPhone" (webcal) → **"Assinado no iPhone"** (passo 3 verde) quando o iPhone lê o link pela 1ª vez: a rota grava `professionals.calendar_fetched_at` (`server.markCalendarFetched`, no máximo a cada 10 min; migration 0076, antes `tenants`, 0046), link novo/desligar zera, e o sheet pergunta `actions.calendarLinkStatus` a cada 4 s com o sheet aberto (até 15 min) e na volta ao app, além do botão "Já assinei" + "Copiar link" (vira "Copiado ✓"); caminho manual em pílulas dentro de "Não abriu?". Direção 1: passo a passo ilustrado `icloud-guide.tsx` (`ICLOUD_STEPS` no `StepGuide`), "Abrir o Calendário" (`calshow:`, só iOS via `install/platform.detectPlatform`), botão **Colar** no campo (`clipboard.readText`; link válido liga na hora) e erro curto embaixo do campo além do toast.

## Leitura do iCloud (direção 1)
- Só a dona (`salon.settings`): para gerente e profissional o cartão não tem as abas e mostra só "Ver no iPhone" (`IphoneCalendarCard icloud={false}`); a lista do iCloud nem é consultada.

- `icloud-url.ts` (puro, sem dependência, usado também no sheet) + `icloud.ts` (reexporta): `normalizeIcloudUrl`/`isIcloudUrl` (só https, `*.icloud.com`, `/published/`: anti-SSRF), `parseIcsEvents` com `ical.js` (RRULE, EXDATE, RECURRENCE-ID, VTIMEZONE; hora sem fuso = UTC-3). Fora: dia inteiro, cancelado, TRANSPARENT, UID `@bubbly` (o nosso link). Teto 3000 eventos.
- **Vários calendários (0061, 25/11):** um link por calendário em `icloud_calendars` (nome lido de `X-WR-CALNAME` por `icsCalendarName`, `event_count`, `synced_at`, `sync_error`; até 10 por estúdio; FORCE RLS). `blocks.icloud_calendar_id` (cascade): cada calendário só refaz/apaga os seus. No sheet: lista com nome + "Lido às HH:MM · N eventos na agenda" ou o erro em vermelho (`icloud-view.ts`), "Tirar" por calendário e "Adicionar outro calendário". Colar o mesmo link de novo só relê. `tenants.icloud_calendar_url` ficou sem uso (remover depois).
- `icloud-server.ts`: `fetchIcloudIcs` (redirect manual revalidando host, 10 s, 2 MB), `readIcloud` (rede + ICS, sem banco), `storeIcloudRead`, `listIcloudCalendars`, `importIcloudCalendar` (lê todos; um com erro não segura os outros) (chamado via `blocks/external-sync.syncExternalCalendars` em `DaySchedule`, Vagas e no layout do Calendário, junto com o Google; no máximo a cada 2 min por estúdio; nunca lança, loga só o tipo do erro).
- Repetição: o iCloud expande RRULE/EXDATE/RECURRENCE-ID na janela (14 dias atrás a 180 à frente, uma linha por ocorrência); o Google usa `singleEvents=true` (mesma janela). Os dois aparecem cinza também no **mês** do Calendário (`calendar/data.ts`).
- `icloud-import.ts`: `importIcloudEvents` (upsert **em lote** de até 500 linhas por INSERT desde 01/12, #296, para não fazer N+1 ao abrir a agenda; uid repetido no lote é descartado; upsert por `external_uid`; não duplica atendimento nem evento do Google com mesmo início+fim; apaga o que sumiu na janela, exceto os convertidos), `clearIcloudEvents`.
- `match.ts`: `guessAppointment(título, clientes, serviços)`: nome completo, ou primeiro nome se for único; palavra inteira, sem acento; serviço mais longo primeiro. Sem cliente = "outro evento". IA (Haiku) para ambíguos ficou para depois.
- Aviso à cliente ao converter (02/12): ao transformar o evento em agendamento, o aviso pelo WhatsApp vem desmarcado (padrão "não") e a dona liga se quiser (ver [agenda.md](agenda.md)). Primeiro acesso: a agenda do celular é opcional ("Usar só a agenda do Bubbly", resultado `calendar: "bubbly"`), e o `IphoneCalendarCard` é reusado na entrada.
- Conversão: `createAppointment` com `fromBlockId` → `blocks/core.convertExternalBlock` (marca `converted_at`, na mesma transação; se o agendamento falhar, desfaz). Bloco convertido sai de `listBlocks`/`overlapsBlock`. Vale para Google e iCloud; o detalhe pede para apagar o evento original.
- Actions: `saveIcloudCalendar` (lê uma vez antes de salvar; devolve nome e nº de eventos), `removeIcloudCalendar(id?)` (sem id = todos).
- O link do iCloud nunca vai para a tela (só um booleano) nem para log.

## Dados

- Desde a A4 o link, "ocultar nomes" e a marca de assinado moram em `professionals` (`calendar_token_hash`, `calendar_hide_names`, `calendar_fetched_at`; migrations 0073 e 0076). As colunas de `tenants` (0031/0046) ficam paradas até a limpeza.
- `blocks.external_uid` (único por estúdio), `blocks.converted_at`, check de `blocks.source` com `'icloud'` (migration `0032_icloud_calendar.sql`).
- `icloud_calendars` + `blocks.icloud_calendar_id` (migration `0061_icloud_calendars.sql`, levou o link antigo de `tenants.icloud_calendar_url`).
- Desde a A6 o feed anônimo acha a dona do hash por `feed_owner_by_token_hash` (função SECURITY DEFINER da 0075) e o link do iPhone e o Google exigem `calendar.own`. O iCloud é do salão e segue com `salon.settings`.

## Regras

- Entram os agendamentos não cancelados da profissional do link e os bloqueios `source='app'` dela e do salão todo (`professional_id` nulo). Ficam fora os eventos importados do Google, o telefone, o valor e a observação. Bloqueio entra pelo fim (`ends_at` depois do começo da janela): férias longas que começaram antes dos 30 dias continuam no calendário.
- Título: "Primeiro nome · Serviço" ou "Atendimento · Serviço" (nome oculto), com "(a confirmar)", "(pediu para remarcar)" ou "(faltou)". Nome do calendário sem `, ; \` (nem todo leitor desfaz o escape). `UID = <id>@bubbly`, assim uma edição atualiza o evento sem duplicar.
- Link vazado: "Gerar link novo" invalida o anterior na hora.
- Token nunca em log nem Sentry: `redactUrl` (`lib/log.ts`) limpa `/api/calendar/<token>` e `?token=` no `onRequestError` e no `beforeSend`/`beforeSendTransaction` do Sentry. O log HTTP do próprio Railway ainda mostra o caminho (só o dono vê).
- Sem rate limit: token de 256 bits não é adivinhável e cada pedido são 2 consultas por índice.

## Ligações

- **Usa:** appointments (`serviceLabel`), blocks, clients, services, google (só `isGoogleConnected` na página, para o aviso).
- **Usado por:** Ajustes.

## Testes

- `tests/unit/icloud.test.ts`, `icloud-fetch.test.ts`, `event-match.test.ts`, `tests/db/icloud-import.test.ts`, `tests/e2e/eventos-externos.spec.ts`.
- `tests/unit/ics.test.ts`, `tests/unit/redact-url.test.ts`, `tests/db/calendar-feed.test.ts` (isolamento por estúdio, cancelados e Google fora, nome oculto, link trocado/desligado), `tests/e2e/calendario-iphone.spec.ts` (sheet ponta a ponta: criar, trocar, ocultar, desligar).

## Por profissional (Equipe, A4)

- O link (.ics) é da profissional; o iCloud **continua do salão** (`icloud_calendars` por estúdio, da main 0061): os eventos entram com `professional_id` nulo e bloqueiam a agenda de todas. Na branch antiga o iCloud era por profissional (`professionals.icloud_calendar_url`), mas a main trocou para vários calendários por estúdio; levar isso para a profissional pede migration (`icloud_calendars.professional_id`) e fica para o segmento de papéis. `professionals.icloud_calendar_url` (copiada na 0073) fica sem uso.

## Calendário do salão no link (segmento 1, Task 9)
- `feedIcs`: com mais de uma profissional e `tenant_features.owner_calendar_all` ligado, o link da **dona** (a profissional ligada à dona; sem ligação, a padrão) traz os atendimentos de todas, com o nome da profissional na frente (`Bia · Maria · Corte`). Os bloqueios continuam os dela e os do salão todo. O link das outras traz só os delas. Salão de uma pessoa: mesmas consultas, numa transação.
- Teste: `tests/db/salon-calendar.test.ts`.
