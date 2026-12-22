# Clientes · Aniversário

Parte da ficha [Clientes](../clientes.md).

## Aniversário

- **Dado:** migration `0110_client_birthday.sql`: `clients.birth_day` e `birth_month` (smallint, anuláveis, sem ano). CHECK: os dois nulos ou os dois preenchidos, dia válido para o mês (29/02 aceito). Anonimizar a cliente (`deleteClientRow`) zera os dois.
- **Regras puras** em `clients/birthday-rules.ts` (sem banco, seguro para o bundle do navegador; `birthday.ts` reexporta): `parseBirthday("dd/mm")` (vazio = `undefined`, inválido = `null`), `toBirthday(dia, mês)` (valida números vindos de vCard/Google/celular) e `birthdayOn(b, "YYYY-MM-DD")`: quem faz 29/02 comemora em 28/02 nos anos não bissextos.
- **Consulta:** `clients/birthday.listBirthdays(tx, from, days)` devolve `{ id, name, phoneE164 | null, date }` por data e nome; **nunca** inclui anonimizada; cliente sem telefone vem com `phoneE164: null` (a tela mostra sem o botão de parabéns e o automático não envia). Vale a janela `from .. from+days-1`, com virada de ano.
- **Cadastro:** `clientInput.birthday` ("dd/mm", erro "Data inválida") vira `ClientInput.birthday`. `insertClient` grava; `updateClientRow` só mexe se o input trouxer aniversário (mesma regra do e-mail), então editar sem preencher não apaga.
- **Importação:** `contacts/parse` lê `BDAY` do vCard (`--MMDD`, `--MM-DD`, `YYYYMMDD`, `YYYY-MM-DD`); `contacts/google` pede `birthdays` e usa `date.day/month` (só ano é ignorado); `native/device-contacts-core` leva `birthday` do plugin. `Candidate.birthday` passa pela prévia e por `importSelected`; `contacts/core.importClients` grava só em cliente nova ou que ainda não tem aniversário (nunca sobrescreve).
- Testes: `tests/unit/client-birthday.test.ts`, `tests/db/client-birthday.test.ts`, `tests/unit/contacts.test.ts`, `tests/unit/device-contacts.test.ts`. Tela: ver abaixo.

### Aniversário na tela

- **Campo** "Aniversário (opcional)" (`ContactFields.BirthdayField`, máscara dd/mm) em Nova cliente e Editar. **Apagar o campo na edição tira o aniversário**: o formulário de edição sempre envia `birthday`; vazio vira `ClientInput.clearBirthday` (a ação `updateClient` decide; `updateClientRow` zera dia e mês). Importação e sem o campo no input continuam sem apagar.
- **Ficha:** linha "🎂 05/03" e botão "Mandar parabéns" (só com WhatsApp) que abre a `ChatSheet` com `congratsText` pronto: a dona revisa e envia, nada sai sozinho. `Client.birthday`/`Client.congrats` vêm de `clientes/page.tsx`.
- **Painel:** `BirthdayBox` (servidor, `birthday-data.loadBirthdays`: hoje + próximos 7 dias) → `BirthdayChip`: chip de vidro "🎂 Hoje: Ana, Bia" que **só existe se alguém faz aniversário hoje**; toque abre a folha com hoje e próximos dias, cada linha com "Parabéns" (sem WhatsApp: "Sem WhatsApp"). Aparece só no dia de hoje, celular e desktop (não passa por `loadDashboard`).
- **Textos:** `birthday-text.ts` (`congratsText`, `formatBirthday`, `firstName`). Atalho "Aniversários" na ficha de Clientes (listagem completa) ainda não foi feito: o chip já cobre os próximos 7 dias.
- Testes: `tests/unit/birthday-text.test.ts`, `tests/db/client-birthday.test.ts` (limpar), `tests/e2e/clientes.spec.ts` (chip, parabéns pronto, apagar).

### Presente de aniversário

- **Ideia:** a dona liga uma oferta em Ajustes > Mensagens > Aniversário (% de 5 a 50, validade de 7 a 90 dias). Ao abrir o **Parabéns** (chip do Painel ou "Mandar parabéns" na ficha), a cliente ganha 1 presente no ano: o parabéns já cita o desconto ("Como presente, você tem 15% de desconto no próximo serviço até 04/01. É só agendar 💜") e o próximo agendamento dela sai com o desconto.
- **Dados** (migration `0111_birthday_gift.sql`; o plano dizia 0101, a pasta já passava de 0110): `tenants.birthday_offer_pct` (null = desligado), `birthday_offer_days` (padrão 30), `birthday_auto_send` (só a coluna; o job das 9h é a Task 5); tabela `birthday_gifts` (RLS por estabelecimento, `UNIQUE (tenant_id, client_id, year)`, `pct` e `valid_until` gravados na criação, `appointment_id` = horário que usa o presente agora); `appointments.birthday_gift_id`.
- **Código:** `clients/birthday-gift-rules.ts` (puro: `giftOffCents`, `giftValidUntil`, `parseOffer`, faixas), `clients/birthday-gift.ts` (`ensureGift`, `pickBirthdayGift`, `claimGift`, `syncGiftWithStatus`, `giftTextResolver`), `clients/birthday-actions.ts` (`grantBirthdayGift`, `loadBirthdayGift`, `saveBirthdayOffer`), `clients/BirthdayOfferCard.tsx` (Ajustes > Mensagens, entra pelo `extra` da Central), `birthday-text.congratsText(nome, salão, gift?)`.
- **Quando nasce o presente:** `ensureGift` roda ao **abrir** a conversa de parabéns (`ChatSheet.onOpenChange`, no chip e na ficha), uma vez por ano; abrir e não enviar também autoriza (a dona é quem decide mandar). Mudar a oferta depois não altera o que já foi dado; oferta desligada não cria presente novo, mas os já dados continuam valendo. O texto pronto vem de `giftTextResolver` (o do ano, se livre e dentro da validade; sem presente ainda, a oferta de hoje); a linha "Desconto de 15% autorizado por você" aparece por pessoa no chip.
- **Aplicação:** ver [agenda.md](../agenda.md) (Presente no agendamento).
- Testes: `tests/unit/birthday-gift.test.ts`, `tests/db/birthday-gift.test.ts`.
- **Conferência no servidor (pós-review):** `grantBirthdayGift` só cria o presente se a cliente faz aniversário hoje (`giftBlock` + `birthdayOn`, 29/02 incluído) e não está anonimizada; senão devolve `NOT_FOUND` ou `NOT_BIRTHDAY`. Na folha de agendar, `useGift` volta a ligado ao trocar de cliente.

### Parabéns automático às 9h

- **Job:** fila `birthdays` do worker (`0 12 * * *` = 9h BRT), `clients/birthday-run.runBirthdays(portFor, now)`. Só salões com `tenants.birthday_auto_send` ligado (padrão desligado; a chave fica no card Aniversário em Ajustes > Mensagens (`saveBirthdayAutoSend`)) e WhatsApp conectado. Fora de 9h-20h (Brasília) não envia nada.
- **Quem recebe:** aniversário hoje (`birthdayOn`, 29/02 vale em 28/02), com telefone, sem `opted_out_at`, não anonimizada. O texto é o `congratsText`; com oferta ligada, `ensureGift` cria o presente do ano e o texto o cita.
- **Idempotência:** migration `0112_birthday_sends.sql` (o plano dizia 0102): `birthday_sends` (id, tenant_id, client_id, year, sent_at, status `sending|sent|failed`, `UNIQUE birthday_sends_client_year`). A linha é reservada (INSERT ... ON CONFLICT DO NOTHING, commit) **antes** de enviar; rodar 2x ou dois workers = 1 envio. Queda entre reservar e enviar deixa `sending` sem reenvio (prefere não mandar a mandar em dobro). Falha **não** tenta de novo no dia (`failed`).
- **Registro:** envio via `sendDirect`; grava em `messages` (`kind: reminder`, `out`) para os tiques, como os lembretes.
- **Sino:** `failed` de hoje vira "Não consegui mandar parabéns para Ana" (`listFailedBirthdays` + `birthdayFailAvisos`, toque abre a conversa; some no dia seguinte).
- Teste: `tests/db/birthday-run.test.ts`. Redeploy do worker é automático no merge.
