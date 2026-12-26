# Clientes · Cadastro

Parte da ficha [Clientes](../clientes.md).

## Cliente sem telefone e Instagram

- Migration `0070_client_optional_phone.sql`: `phone_e164` aceita null (o único por estúdio continua; nulls não colidem) e coluna `instagram` (o @ sem arroba). `clients/schema.ts`: telefone vazio = sem telefone; `normalizeInstagram` aceita "@maria", "maria" ou o link do perfil.
- Telas: `ContactFields.tsx` (`PhoneField` "WhatsApp (opcional)" com dica, `InstagramField` com @ desenhado) na Nova cliente e no Editar. Lista mostra telefone, senão `@insta`, senão "Sem WhatsApp" (`contactHint`); ficha mostra `ContactLine` (telefone ou "Sem WhatsApp" · @ com link · e-mail). Busca acha pelo @. Para exibir telefone guardado use `lib/phone.phoneLabel` (null/`anon:` = "").
- Sem telefone nada tenta sair: lembrete e 2º aviso não reservam o horário (`phone_e164 is null` junto do SAIR em `reminders/core` e `nudge`), mensagem do agendamento/cancelamento/sinal = pulada, remarcação devolve `no_phone` (toast "Sem WhatsApp"), mensagem manual = `NO_PHONE`. `ChatSheet` com `phone=""` mostra a conversa antiga e troca o campo por um aviso. Agendar: seletor mostra "Sem WhatsApp", resumo troca a prévia por aviso e "Pedir à cliente" diz para combinar o Pix por fora; card/edição escondem "Avisar a cliente no WhatsApp".
- Importação (vCard/CSV/Google/agenda) continua exigindo telefone: é a chave de duplicidade.
- Testes: `tests/unit/clients-schema.test.ts`, `tests/db/client-no-phone.test.ts`, `tests/e2e/clientes.spec.ts`.
- 30/11: campo E-mail saiu das folhas Nova cliente e Editar (pedido do usuário). `updateClientRow` só mexe no e-mail se vier no input, então o que já está salvo (e o convite do Google Agenda) continua.
- 30/11 (agendar): `NewClientSheet` aceita uso controlado (`open`/`onOpenChange`, `nested`, `trigger={false}`, `onCreated(id)`). Na folha de agendar (`NewAppointmentSheet`): link **"Nova cliente"** no passo "Para quem?" (`BookingSteps.onNewClient`) e botão "Nova cliente" no estado sem clientes; ao salvar recarrega `loadBookingOptions`, a cliente já vem escolhida e o fluxo pula para o serviço. Teste: `tests/e2e/agendamento.spec.ts`.

## Seleção e exclusão em lote

- Botão **Selecionar** no topo (celular e desktop) liga o modo seleção (`clients/BulkSelect.tsx`: `BulkProvider`, `SelectButton`, `BulkHeader`, `BulkBar`). Cada linha vira um marcador (`ClientRow` com `role="checkbox"`, sem deslizar nem abrir ficha); "Selecionar todas (N)" vale para a lista de agora (busca/filtro); escolhidas que saem da lista pela busca não são excluídas.
- A barra de ações entra no lugar da barra de abas (`html[data-select] .tabbar` no globals.css); no desktop fica presa embaixo da coluna da lista. Ações em `ACTIONS` (hoje só Excluir).
- Confirmação em folha: `actions.previewDeleteClients` → `core.bulkDeletePreview` (quantas saem de vez, quantas têm histórico e viram "Cliente removida", quantas têm horário marcado; o horário fica na agenda, sem lembrete). Exclusão: `actions.deleteClients` → `core.deleteClientRows`, cada cliente num savepoint com a mesma regra de `deleteClientRow`; devolve `{removed, anonymized, failed}`. Até `BULK_DELETE_MAX` = 200 por chamada (`clients/schema.ts`); a tela manda em partes.
- **Sem limite de 200:** `searchClients` traz todas (lista, filtros e seletores do agendar). As seções por letra usam `content-visibility: auto` para não desenhar o que está fora da tela.
- Testes: `tests/db/clients-delete.test.ts` (lote + outro salão), `tests/e2e/clientes.spec.ts`.

### Link "complete seu cadastro"

- **Ideia:** com a chave "Pedir o aniversário no 1º agendamento" ligada (Ajustes > Mensagens > Aniversário, padrão desligada, `tenants.profile_link_on`), a mensagem de agendamento do **1º agendamento** de um cliente **sem aniversário** e com WhatsApp ganha a linha "Quer receber um mimo no seu aniversário? Complete aqui: {link}" (antes do pedido de confirmação quando a mensagem vale como 1º aviso). A prévia da folha de mensagens mostra "(link do cadastro)".
- **Dados** (migration `0113_profile_links.sql`; o plano dizia 0103): `client_profile_links` (só o SHA-256 do token; 60 dias; `used_at`; FK composta tenant+cliente, RLS por estabelecimento) e `profile_link_attempts` (freio por IP: hash do IP + hora, **sem tenant**, de propósito: a página é pública). `tenants.profile_link_on` com `GRANT UPDATE`.
- **Código:** `clients/profile-link-rules.ts` (puro: `shouldAskProfile`, `profileLine`, `parseProfileInput`, validade e hora do freio), `clients/profile-link.ts` (`createProfileLink`, `profileUrlFor` = confere o "1º agendamento" e cria o link, nunca derruba o envio; `loadProfileView`; `saveProfile`), `clients/ProfileForm.tsx`, página `app/c/[token]/page.tsx`, rota `app/api/c/[token]/route.ts` (POST), ação `birthday-actions.saveProfileLink`.
- **Regras:** link usado reabre para corrigir até vencer; cliente anonimizada = link inexistente (404); só mexe em nome e aniversário (nunca telefone); 11ª tentativa do mesmo IP na hora = `LINK_RATE_LIMITED` (429); vencido = `EXPIRED` (410). Os dois códigos novos estão em `lib/errors.ts`. Dado do cliente só pelo tenant do link (`withTenant`); leitura do link por hash usa `getDb()` como a página de sinal (`/p/`).
- **Rota pública:** `/c/` liberada no `proxy.ts` (`/api` já fica fora do matcher). Ver [plataforma.md](../plataforma.md) e [whatsapp.md](../whatsapp.md).
- Testes: `tests/unit/profile-link.test.ts`, `tests/db/profile-link.test.ts`, `tests/e2e/perfil-cliente.spec.ts`.
