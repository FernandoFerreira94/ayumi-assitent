# Google (login, Agenda, Contatos)

Atualizado em 08/12/2026 (vínculo com Google Contatos).

**Em linguagem simples:** a profissional entra com a conta Google, e cada agendamento aparece também no Google Agenda dela (a cliente com e-mail recebe o convite). O que ela já tem marcado no Google entra no Bubbly como horário ocupado, e a lista de contatos do Google pode virar clientes. Dá para desligar quando quiser, e isso apaga o que veio do Google.

**Finalidade:** login com Google, espelhar cada agendamento no Google Agenda da dona (a cliente com e-mail recebe convite) e trazer os eventos do Google como horário ocupado. Também fornece o token para importar Google Contatos.

## Arquivos
- `features/google/server.ts`: `googleAccessToken`, `calendarForTenant`, `syncAppointmentSafe` (nunca derruba o agendamento), `isGoogleConnected`, `isGoogleCalendarConnected` (exige o escopo da agenda em `account.scope`, `scope.ts`; usado pela entrada de primeiro acesso), `importExternalEvents`.
- `calendar.ts`: cliente REST mínimo (`fetch` injetável), `refreshAccessToken`, `toExternalEvent`.
- `sync.ts` (`syncAppointment`: cancelado apaga o evento; o evento leva `location` = `tenants.address` do estúdio), `import.ts` (`importGoogleEvents`: janela `[from, to)` vira `blocks.source='google'`, ignora eventos criados pelo app; grava **em lote** de até 500 por INSERT desde 01/12, #296, sem N+1 na agenda).
- App da loja (26/11, #244): o Google não abre na WebView, então ligar a agenda em Ajustes > Calendários e no primeiro acesso usa o navegador do sistema com token de uso único (`native-auth/link-start`, `link`, `linked`, volta por `br.app.bubbly://google`); ver [apps-loja.md](apps-loja.md).
- Primeiro acesso (`onboarding/EntryFlow`): `linkSocial` do Google e `isGoogleCalendarConnected`; a agenda é opcional.
- UI: `GoogleCard.tsx` (`/ajustes/calendarios`; volta do OAuth cai lá), `RetrySyncButton.tsx`, `actions.disconnectGoogle`/`retrySync`.
- Desconectar com o Google como única entrada: `disconnectGoogle` devolve `VALIDATION`; o card troca o aviso por "Crie uma senha antes de desconectar" + botão que abre `CreatePasswordSheet.tsx` → `actions.createPassword` (Better Auth `setPassword`, cria a conta `credential`). Depois o desconectar funciona e o login vira e-mail + senha. No sheet, o botão Criar senha só libera quando as duas senhas batem e têm o mínimo (`lib/password.ts` `passwordPairState`, mesmo `PASSWORD_MIN` do zod); aviso vermelho/verde com `aria-live`. Testes: `tests/unit/google-create-password.test.ts`, `tests/unit/password-pair.test.tsx`. Aviso de falha: `appointments/sync-warning.ts`.
- Auth: `lib/auth.ts` (Better Auth, escopos Google), `lib/auth-client.ts`.
- Escopos (25/11/2026): só `calendar.events` + `contacts.readonly` (`scope.ts`), para a verificação do Google. O app só usa `calendars/primary/events` (listar, criar, atualizar, apagar); NÃO chamar `calendarList`, `calendars` nem `settings` sem pedir escopo novo. `hasCalendarScope` aceita `calendar.events` e o antigo `calendar` (contas que já autorizaram). Mudou escopo? Atualizar a seção 5 de `site/public/privacidade.html`.

- Vínculo com Google Contatos (08/12): ao abrir Clientes, `contacts/GoogleChanges.tsx` chama `contacts/actions.checkGoogleContacts` por trás da tela, no máximo 1 vez a cada 10 min por aba (`sessionStorage`). `contacts/google.fetchGooglePeople` lê id, nome e telefones; a regra pura `contacts/google-sync-rules.diffGoogle` decide: valor no Bubbly igual ao último visto no Google = atualiza sozinho; editado no Bubbly = aviso (Atualizar ou Manter, `resolveGoogleChanges`); clientes antigas ligam pelo telefone (nome diferente vira aviso). Telefone que já é de outra cliente nunca é trocado. Sem Google, sem permissão, expirado ou rede fora: silêncio. Conta só leitura não grava nem avisa. Testes: `tests/unit/google-sync-rules.test.ts`, `google-changes.test.tsx`, `tests/db/google-sync.test.ts`.

## Dados
- Última leitura da agenda: `tenants.google_synced_at`, `google_event_count`, `google_sync_error` ('reconnect' | 'failed'), gravados em `importExternalEvents`; o `GoogleCard` mostra "Agenda principal · Lido às HH:MM · N eventos" (migration 0061). Só a agenda **principal** da conta ligada é lida.
- `clients.google_contact_id` (resourceName), `google_name`, `google_phone` (último valor visto no Google), migration 0127; índice único parcial por estúdio no id.
- Tokens nas tabelas do Better Auth (`account`, migration `0002_auth.sql`), `appointments.google_event_id`, `blocks` com `source='google'`.

## Ligações
- **Usa:** appointments.
- **Usado por:** appointments (sync ao criar/editar/status; import ao abrir o dia), vagas (import antes de calcular), contacts (token), shell/Ajustes.

## Cuidados
- OAuth em modo Teste: só e-mails de teste entram; `ALLOWED_EMAILS` libera o app.
- Problema conhecido: "Google Agenda pedindo reconectar sempre" (investigar refresh/escopo em `calendar.refreshAccessToken` e `server.googleAccessToken`).
- Testes: `tests/unit/google-calendar.test.ts`, `google-import.test.ts`.
- Evento do Google é só leitura no app; nunca identificar cliente pelo título.
- Tokens do Google ficam **cifrados** (`account.encryptOAuthTokens`). Leitura/escrita direta por SQL passa por `features/google/token-crypto.ts` (`readToken`/`writeToken`); linha antiga em texto puro continua valendo. Desconectar revoga no Google (`calendar.revokeToken`) antes de apagar e também apaga os `blocks` com `source='google'` e o vínculo das clientes com o Google (`contacts/google-sync.forgetGoogleLinks`; nome e telefone da cliente ficam) (Uso Limitado, prometido na privacidade).
