# Google (login, Agenda, Contatos)

**Finalidade:** login com Google, espelhar cada agendamento no Google Agenda da dona (a cliente com e-mail recebe convite) e trazer os eventos do Google como horário ocupado. Também fornece o token para importar Google Contatos.

## Arquivos
- `features/google/server.ts`: `professionalGoogleAccount(professionalId)` (conta Google do login ligado à profissional; dona sem vínculo vale pela padrão; `professionalGoogleAccountRaw` = tokens ainda cifrados), `googleAccessToken(professionalId)`, `calendarForProfessional`, `syncAppointmentSafe(tenantId, appointmentId)` (lê a profissional do próprio atendimento; nunca derruba o agendamento; sem Google dela devolve `skipped`), `isGoogleConnected(professionalId)`, `connectedProfessionalIds(tenantId)`, `isGoogleCalendarConnected(professionalId)` (exige o escopo da agenda em `account.scope`, `scope.ts`; usado pela entrada de primeiro acesso), `importExternalEvents(tenantId)` (uma importação por profissional conectada).
- `calendar.ts`: cliente REST mínimo (`fetch` injetável), `refreshAccessToken`, `toExternalEvent`.
- `sync.ts` (`syncAppointment`: cancelado apaga o evento), `import.ts` (`importGoogleEvents(tx, tenantId, professionalId, …)`: janela `[from, to)` vira `blocks.source='google'` da profissional, ignora eventos criados pelo app; a limpeza só mexe nos blocos dela e nos antigos sem profissional, que ela adota).
- UI: `GoogleCard.tsx` (`/ajustes/calendarios`; volta do OAuth cai lá), `RetrySyncButton.tsx`, `actions.disconnectGoogle` (apaga o Google do login ligado à profissional do usuário logado e os eventos importados dela e os antigos sem profissional)/`retrySync`.
- Desconectar com o Google como única entrada: `disconnectGoogle` devolve `VALIDATION`; o card troca o aviso por "Crie uma senha antes de desconectar" + botão que abre `CreatePasswordSheet.tsx` → `actions.createPassword` (Better Auth `setPassword`, cria a conta `credential`). Depois o desconectar funciona e o login vira e-mail + senha. No sheet, o botão Criar senha só libera quando as duas senhas batem e têm o mínimo (`lib/password.ts` `passwordPairState`, mesmo `PASSWORD_MIN` do zod); aviso vermelho/verde com `aria-live`. Testes: `tests/unit/google-create-password.test.ts`, `tests/unit/password-pair.test.tsx`. Aviso de falha: `appointments/sync-warning.ts`.
- Auth: `lib/auth.ts` (Better Auth, escopos Google), `lib/auth-client.ts`.
- Escopos (25/11/2026): só `calendar.events` + `contacts.readonly` (`scope.ts`), para a verificação do Google. O app só usa `calendars/primary/events` (listar, criar, atualizar, apagar); NÃO chamar `calendarList`, `calendars` nem `settings` sem pedir escopo novo. `hasCalendarScope` aceita `calendar.events` e o antigo `calendar` (contas que já autorizaram). Mudou escopo? Atualizar a seção 5 de `site/public/privacidade.html`.

## Dados
- Última leitura da agenda: `tenants.google_synced_at`, `google_event_count`, `google_sync_error` ('reconnect' | 'failed'), gravados em `importExternalEvents`; o `GoogleCard` mostra "Agenda principal · Lido às HH:MM · N eventos" (migration 0061). Só a agenda **principal** da conta ligada é lida.
- Tokens nas tabelas do Better Auth (`account`, migration `0002_auth.sql`), `appointments.google_event_id`, `blocks` com `source='google'`.

## Ligações
- **Usa:** appointments.
- **Usado por:** appointments (sync ao criar/editar/status; import ao abrir o dia), vagas (import antes de calcular), contacts (token da profissional do login), shell/Ajustes, pendências (`listPendencias` recebe os ids das profissionais conectadas: só os atendimentos delas entram em "não chegou ao Google").

## Cuidados
- OAuth em modo Teste: só e-mails de teste entram; `ALLOWED_EMAILS` libera o app.
- Problema conhecido: "Google Agenda pedindo reconectar sempre" (investigar refresh/escopo em `calendar.refreshAccessToken` e `server.googleAccessToken`).
- Testes: `tests/unit/google-calendar.test.ts`, `google-import.test.ts`, `tests/db/google-professional.test.ts` (conta Google por profissional, sem login não sincroniza, import por profissional).
- Por profissional (A4): o mesmo evento do Google em duas contas do mesmo salão não é suportado (índice único `blocks(tenant_id, google_event_id)`); o bloco fica com quem importou primeiro. A linha de status em Ajustes (`tenants.google_synced_at/_event_count/_sync_error`) continua uma por salão: com várias profissionais conectadas, mostra a última leitura.
- `connectedProfessionalIds`/`professionalGoogleAccount` leem `professionals` como dono do banco só para achar a padrão (precisa de papel que ignora RLS, como retenção e exclusão de conta).
- Evento do Google é só leitura no app; nunca identificar cliente pelo título.
- Tokens do Google ficam **cifrados** (`account.encryptOAuthTokens`). Leitura/escrita direta por SQL passa por `features/google/token-crypto.ts` (`readToken`/`writeToken`); linha antiga em texto puro continua valendo. Desconectar revoga no Google (`calendar.revokeToken`) antes de apagar e também apaga os `blocks` com `source='google'` (Uso Limitado, prometido na privacidade).

## Calendário do salão (segmento 1, Task 9, migration 0081)
- Salão com equipe (mais de uma profissional cadastrada): o atendimento vai para o Google da profissional dele **e** para o da dona (`tenant_features.owner_calendar_all`, padrão ligado), sem repetir a mesma conta. `google/salon-calendar.ts`: `salonCalendarTargets(tx, id)` (a profissional primeiro, depois a dona) e `syncSalonAppointment(tx, id, portFor)`.
- O evento da profissional continua em `appointments.google_event_id` (pendências e importação usam). Cada conta que tem o evento fica em `google_event_links (appointment_id, account_user_id, event_id)` (RLS via o atendimento). A 0081 registra os eventos que já existiam na conta que os tem (a do login ligado à profissional do atendimento; sem ele, a da dona). Nada é atribuído por palpite: `google_event_id` sem vínculo (conta desconectada antes da 0081) não é de ninguém e, se a profissional tiver Google, ganha um evento novo. Erro numa conta (token, rede, `invalid_grant`) não apaga o vínculo: o evento continua lá e o vínculo o mantém fora da importação (senão voltaria como bloqueio); a próxima sincronização tenta de novo. Conta sem Google (`calendarForUser` null, só quando não há conta/token) também mantém o vínculo. Erro de autenticação na conta da profissional do atendimento devolve `auth` (o app pede para reconectar).
- Remarcar atualiza nas duas; cancelar apaga nas duas; trocar de profissional (Bia → Carla) apaga no Google da Bia, cria no da Carla e só atualiza o da dona. Cópia da dona: título `Bia · Corte — Maria` e **sem convite** à cliente (o convite vai só pelo evento da profissional). Erro no Google de uma conta não impede a outra; o resultado de `syncAppointmentSafe` é o da profissional.
- Salão de uma pessoa (uma profissional cadastrada): `syncAppointmentSafe` segue o caminho de sempre (`syncAppointment`, um evento em `google_event_id`) e também grava o vínculo da conta (`accountUserId`; só banco, nada muda no Google), para o salão que virar equipe atualizar o evento que a dona já tem em vez de duplicar. A escolha é um `count(professionals) > 1` na mesma leitura do atendimento.
- Importação: `importGoogleEvents` ignora também os eventos de `google_event_links` (a cópia na agenda da dona não volta como bloqueio dela).
- Conta Google por login: `server.calendarForUser(userId)` (mesma renovação de token de `googleAccessToken`).
- Testes: `tests/db/salon-calendar.test.ts`, `tests/db/migration-0081.test.ts` (banco descartável `assist_mig0081_test`).
