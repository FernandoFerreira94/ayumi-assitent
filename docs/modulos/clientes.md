# Clientes (cadastro e importação)

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** é o cadastro das clientes: buscar enquanto digita, ver a ficha (visitas, faltas, crédito, pacotes, aniversário), conversar no WhatsApp, importar contatos do celular, Google ou arquivo e saber quem está sumida para chamar de volta. A cliente pode não ter telefone, e a profissional manda parabéns (ou deixa automático às 9h) com um presente de desconto.


**Finalidade:** lista das clientes do estúdio com busca enquanto digita, cartão com histórico/resumo e conversa, e importação de contatos (Google Contatos, arquivo `.vcf`/`.csv`, iCloud via vCard exportado e, no app da loja, a agenda do celular).

## Onde está cada assunto

| Vai mexer em… | Abra |
|---|---|
| cadastro, seleção em lote, sem telefone, link de cadastro | [cadastro](clientes/cadastro.md) |
| histórico, para chamar, desktop, lista de espera | [histórico e retorno](clientes/historico-e-retorno.md) |
| aniversário, presente e parabéns automático | [aniversário](clientes/aniversario.md) |
| clientes por profissional no plano Empresa | [por profissional](clientes/por-profissional.md) |

## Regras que não podem quebrar

- Telefone sempre por `lib/phone.ts`. Cliente aceita número de outro país começando com `+` (`toClientE164`, `maskClientPhone`); sem `+` é Brasil. Link público e WhatsApp do estabelecimento seguem só Brasil.
- Excluir cliente com agendamentos: conferir o efeito em agenda e financeiro.
- Clientes por profissional: o que é escondido não sai do servidor ([por profissional](clientes/por-profissional.md)).

## Arquivos
- `features/clients/actions.ts`: `createClient`, `updateClient`, `deleteClient`, `loadClientCard`.
- `features/clients/core.ts`: `insertClient`, `searchClients`, `updateClientRow`, `deleteClientRow`, `clientSummary`.
- UI: `ClientRow.tsx` (cartão grande, abre conversa; desliza: à direita Editar e Agendar, à esquerda só Excluir, sempre com confirmação; as bordas roxa e vermelha avisam cada lado), `ClientSearch.tsx` (troca `?q=` sem Enter/reload), `NewClientSheet.tsx`.
- `features/contacts/*`: `parse.ts` (vCard/CSV, dedup por telefone), `google.ts` (People API; 401/403 = reconectar), `core.markExisting`/`importClients(tx, tenantId, list, createdBy?)` (importação feita pela profissional grava `created_by_professional_id` = ela e as importadas entram na lista dela), `actions.previewFromFile`/`previewFromGoogle`/`previewFromDevice`/`importSelected`, `ImportSheet.tsx`. Agenda do celular: `features/native/device-contacts*` (plugin `@capacitor-community/contacts`; botão só aparece com o plugin no APK); `NewClientSheet` tem "Escolher da agenda do celular". iPhone fora do app da loja (Safari/PWA): link de texto "Como exportar os contatos do iPhone" abre o passo a passo do .vcf (`contacts/iphone-guide.tsx`, StepGuide de 6 passos); no app da loja no iPhone, permissão negada mostra o "Como liberar". Quem mostra o quê: `contacts/platform.ts` (`contactsHelpFor`). Nome ou telefone mudado no Google Contatos: faixa "N contatos mudaram no Google" no topo de Clientes (`contacts/GoogleChanges.tsx`), regras em [google.md](google.md). Arquivo > 2 MB = `FILE_TOO_LARGE` (cliente e servidor); `serverActions.bodySizeLimit` = 3mb no `next.config.ts`.
- Tela: `app/(app)/clientes`.

## Dados
- `clients` (nome, telefone E.164 **opcional** e único por estúdio, `instagram` opcional, e-mail só vindo de importação). E-mail recebe o convite do Google Agenda.
- `clients.created_by_professional_id` (0079, `on delete set null`): a profissional que cadastrou. `createClient` grava `ownAgendaId(me)` (login de profissional); dona e gerente gravam null. Importação de contatos não grava (é da dona). Usado no recorte "clientes da profissional" (ver [por profissional](clientes/por-profissional.md)).

## Ligações
- **Usa:** appointments (resumo/histórico), messaging (conversa no cartão), google (token para contatos).
- **Usado por:** appointments (seletor `LetterPicker`, `loadBookingOptions`), messaging/inbound (acha a cliente pelo telefone: `replies.phoneCandidates`), reminders.

## Cuidados
- Telefone sempre por `lib/phone.ts`. Cliente aceita número de outro país começando com `+` (`toClientE164`, `maskClientPhone`); sem `+` é Brasil. Link público e WhatsApp do estabelecimento seguem só Brasil. a resposta do WhatsApp só casa com a cliente se o telefone estiver normalizado.
- Nomes curto/completo aparecem nas mensagens (primeiro nome).
- Excluir cliente com agendamentos: confira o efeito em agenda e financeiro.
- Testes: `tests/e2e/clientes.spec.ts`, `tests/e2e/retorno.spec.ts`, `tests/db/contacts.test.ts`.
- **Tour da página** (`PageTourGate id="clientes"`): alvos `data-tour="cli-trazer"` (Importar/Novo) e `cli-busca`. Não abre em link com `q`, `f`, `p`, `c` ou `trazer`; parâmetro novo que abra folha ou filtro entra no `quiet`. E2e: `tour-paginas.spec.ts`.

## Em vidro (só com a chave)
- Ficha: Histórico, Editar e Excluir no menu "Mais" (`ClientGlass.ClientMenu`); `HistorySheet` aceita `open`/`onOpenChange` sem botão próprio. Excluir = segurar cerca de 1 s ou tocar duas vezes (`HoldDelete`). Lista de espera e Pendências usam `ui/ChipVidro`. E2E: `vidro-clientes.spec.ts` (conta `e2e-vidro-clientes`).

## Exclusão (LGPD, 13/11)
- `clients/core.deleteClientRow`: sem agendamento apaga; com histórico **anonimiza** (`name = "Cliente removida"`, `phone_e164 = anon:<id>`, sem e-mail/observações, conversa apagada, `anonymized_at`). Atendimentos ficam para o financeiro.
- `searchClients` esconde anonimizadas (lista e seletores). A porta da Evolution recusa telefone que não seja `+dígitos`, então ninguém recebe mensagem para `anon:`.
- Migration `0033_client_anonymize.sql`.

## Total de clientes (25/11)

- Topo de `/clientes` (celular e desktop): `clients/ClientCount.tsx` mostra o total em destaque ("128 clientes no total"); com busca ou filtro vira "12 de 128 clientes".
- `clients/core.countClients`: um `count(*)` sem as anonimizadas; o salão vem do RLS (`withTenant`). O tile "Clientes" do resumo no desktop usa o mesmo número.
- Testes: `tests/db/tenancy.test.ts` (isolamento + anonimizada), `tests/e2e/clientes.spec.ts`.
