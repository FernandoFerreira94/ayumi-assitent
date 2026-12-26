# Siri e Atalhos do iPhone (só leitura)

Atualizado em 26/12/2026. Os comandos da Siri no app só chegam às pessoas numa versão nova do app, ainda não publicada.

**Em linguagem simples:** a pessoa fala com a Siri ("Agenda de hoje no Bubbly") e ouve a resposta sem abrir o app. Os comandos vêm prontos no app do iPhone, sem ativar nada: basta instalar e entrar na conta. Só leem; "Novo agendamento" apenas abre o app na folha, e quem marca é a pessoa. Quem tinha um Atalho antigo, criado no PWA, continua funcionando.

> **Estado em 26/12:** o Swift foi **compilado no simulador pelo `ios-check` em 26/12/2026**; **ainda não testado num iPhone**. Depois disso o `Resumo do dia` passou a exigir este aparelho desbloqueado: rodar o `ios-check` de novo. Os comandos só chegam às pessoas numa **versão nova do app, ainda não publicada**.

**Frase falada ou comando?** O texto que a Siri responde vem do servidor: mudou, não precisa de build. Comando novo, ou outra frase para chamá-lo (`BubblyShortcuts`), precisa de build e versão nova na loja.

## Comandos de voz do app

| Atalho na Siri | Rota (`/api/v1/siri/…`) | O que fala |
| --- | --- | --- |
| Agenda de hoje / de amanhã | `agenda-hoje`, `agenda-amanha` | os atendimentos do dia |
| Próximo cliente | `proximo` | o próximo, hoje ou nos 7 dias seguintes |
| Falta confirmar | `confirmar` | quem não confirmou hoje (o que não terminou) e amanhã |
| Livres hoje / amanhã | `livres-hoje`, `livres-amanha` | expediente menos atendimentos (falta não ocupa), bloqueios, pausa e, hoje, o que passou; bloqueio que vira o dia é cortado no dia pedido |
| Resumo do dia | `resumo` | quantidade, valores e quem falta confirmar |
| Novo agendamento | sem rota: abre `br.app.bubbly://novo` | o app vai para `/agenda?novo=1`, a folha abre e o parâmetro sai do endereço (`QuickBook`) |

- **Rota:** `GET`, `Authorization: Bearer bub_…` de escopo `siri`, resposta `{ fala }` (`app/api/v1/siri/[comando]/route.ts` → `features/siri/server.ts`). Ordem: limite por IP, comando conhecido (404), chave, limite por chave, vínculo atual do login. Sem chave, chave ruim ou sem vínculo: o mesmo 401. Limite: 429. Erro: 500 com frase, log só `errInfo` (nunca chave nem nome). `no-store`, `noindex`.
- **Quem ouve o quê** (`resolveDevice`): profissional, só a própria agenda; dona ou gerente com profissional ativa, a dela; sem ela, todas. Valores só no resumo e só para quem pode ver (`canAs`); no salão todo, o dinheiro de quem aluga não soma. Livres sem profissional definido e com 2+ ativos: manda abrir o app.
- **Privacidade:** só o primeiro nome. `Resumo do dia` (fala dinheiro) pede o próprio aparelho desbloqueado, mesmo se o pedido vier do Watch (`requiresLocalDeviceAuthentication`); `Novo agendamento` pede autenticação; os outros respondem com a tela bloqueada.

## Ciclo da chave

- **Emissão:** `SiriLink` (layout `(app)`) roda `syncWidget` ao montar e ao voltar para a frente (`visibilitychange`, uma sincronia por vez). Dono igual (`estúdio:usuário`): nada. Sem chave ou outro dono: desliga no aparelho, `linkSiri` emite (`issueDeviceToken`) e o plugin guarda. Máximo de 3 ativas por usuário no escopo `siri`.
- **Saída da conta ou exclusão:** `unlinkDeviceOnSignOut` (`features/native/device-link.ts`) limpa o aparelho e depois revoga (`unlinkSiri`), junto com o widget, em no máximo 2 s. O convite em outro e-mail ("Entrar com outra conta") faz o mesmo. Enquanto a conta sai, `syncWidget` não emite nem liga chave (`setLeaving` em `widget-core.ts`); se a saída falha, ou na exclusão (que não recarrega a página), a trava é desfeita.
- **Troca ou redefinição de senha:** `lib/auth.ts#dropSiriKeys` revoga todas as chaves `siri` da pessoa, em todos os aparelhos (`revokeSiriKeysOfUser`); a Siri pede para abrir o app uma vez. `widget` e `read` continuam valendo. Falha na revogação não desfaz a troca (log `siri_revoke_failed`).
- **401:** o app apaga a chave recusada e a Siri manda abrir o Bubbly; a próxima abertura emite outra.
- **Reinstalação:** o Keychain sobrevive à desinstalação; sem a marca `siri_ligada` no `UserDefaults`, a chave antiga é apagada ao ler.
- Trocar de conta sem sair não revoga a anterior no servidor (o limite de 3 contém).

## Arquivos do app do iPhone

- Web: `features/siri/actions.ts` (`linkSiri`, `unlinkSiri`); `features/native/siri.ts` (`siriPlugin`, null fora do iPhone ou em app sem o plugin), `SiriLink.tsx`, `device-link.ts`, `links.ts` (`br.app.bubbly://novo`).
- `mobile/ios/App/App/Siri/` (App Intents com `@available(iOS 16.0, *)`; o app segue instalando no 15): `BubblyIntents`, `BubblyShortcuts` (8 atalhos, o limite da Apple é 10; toda frase com o nome do app), `SiriPlugin` (`BubblySiri`; só aceita https do host do app), `SiriStore` (Keychain, só neste aparelho), `SiriClient` (8 s, sem seguir redirecionamento; falha nunca vira "agenda livre"), `MainViewController` (registra o plugin; criado no `SceneDelegate`).
- `Info.plist` (`INAlternativeAppNames`: como se fala o nome) e `PrivacyInfo.xcprivacy` (declara o `UserDefaults`).
- Compilar sem assinar: workflow `ios-check` do `codemagic.yaml`, disparado à mão ([apps-loja.md](apps-loja.md)).

## Chaves, limite e código comum

- `features/atalhos/token.ts`: `newApiToken` (`bub_` + 32 bytes base64url), `hashApiToken` (SHA-256), `isApiTokenShape`, `tokenLast4`, `bearerToken` (lê `Authorization: Bearer`).
- `core.ts` (puro, testável): `falaAgenda`, `falaProxima`, `falaResumo`, `falaResumoSalao`, `falaPendentes`, `falaLivres`, `livresDoDia`, `nextOf`, `spokenHour` ("às duas e meia da tarde", "ao meio-dia"), `numberWords` (0–59 por extenso), `spokenTime` ("9h", só nos dados). Fala corrida para a Siri: números e horas por extenso, poucos pontos, valor sem ",00", `parseDia`, `dayOf`, `publicRow`. A frase nasce no servidor: dá para melhorar o texto sem versão nova do app nem reinstalar o Atalho. **Só o primeiro nome da cliente** (a Siri fala alto), sem telefone.
- `rate.ts`: limite em memória: 60/min por IP **antes do banco**, 30/min e 500/dia por chave. Zera a cada deploy; com mais de uma instância do web, mover para o Postgres.
- `server.ts`: `activeTokenByHash` (como dono do banco: ainda não se sabe o estúdio), `markTokenUsed` (no máximo a cada 10 min), `loadRows` (via `withTenant` + `appointments/core.listDay`), `handleAtalho` (casca das rotas), `listApiTokens`.
- `device-key.ts`: emite, desliga e resolve a chave de aparelho (Siri e [widget](widget.md)).
- `tokens-shared.ts`: `MAX_ACTIVE_TOKENS`, tipo `TokenItem` (fora do `"use server"`).

## Dados

- Tabela `api_tokens` (migration `0047_api_tokens.sql`, RLS por estúdio): `token_hash` único, `scope` (`read`; `widget` desde a migration `0146_widget_token_scope.sql`; `siri` desde a `0170_siri_token_scope.sql`), `last4`, `name`, `user_id`, `last_used_at`, `revoked_at`. Separada do `tenants.calendar_token_hash`: desligar uma não derruba a outra.
- `pairing_expires_at` (migration `0048`): preenchido = código de pareamento pendente (não abre a agenda, não conta no limite de 3, não aparece na lista). `redeemPairing` troca numa UPDATE atômica: grava o hash da chave nova e zera o prazo.
- Uma chave só vale na rota do seu escopo: `/api/v1/atalhos/*` aceita `read`, `/api/v1/widget/agenda` aceita `widget`, `/api/v1/siri/*` aceita `siri`.
- `activeTokenByHash` agora devolve também `scope` e `userId` (o widget usa o `userId` para achar o vínculo atual em `membershipOf` e filtrar pela profissional). `listApiTokens` lista só `read`, então chaves de widget não aparecem como "Atalhos". `OPEN` e `clientIp` passaram a ser exportados e o widget reaproveita `loadRows`, `allowIp`, `allowToken`. Detalhes em [widget.md](widget.md).

## Atalhos antigos (criados no PWA)

A tela de ativar saiu do PWA em 23/11 (`/ajustes/siri` redireciona para `/ajustes`) e nada mais cria chave `read` nem código de pareamento; as já emitidas continuam valendo nas rotas abaixo (GET, `Authorization: Bearer bub_…`).

Resposta padrão: **texto puro** (`text/plain`), só a frase. Assim "Obter Conteúdo do URL" → "Falar" funciona sem passo de dicionário (antes a Siri lia o JSON inteiro). JSON só com `?formato=json` ou `Accept: application/json`.

| Rota | Parâmetros | Resposta JSON (`?formato=json`) |
| --- | --- | --- |
| `/api/v1/atalhos/agenda` | `dia=hoje\|amanha` | `{ fala, dia, atendimentos[] }` (hoje: a frase lista só o que falta) |
| `/api/v1/atalhos/proxima` | — | `{ fala, proxima }` (hoje e próximos 7 dias; "daqui a 40 min") |
| `/api/v1/atalhos/resumo` | `dia=hoje\|amanha` | `{ fala, dia, total }` (previsto, recebido, sem confirmar) |

- Sem chave, chave errada ou desligada: **o mesmo 401** com a frase "Esse atalho não está mais ligado…". Limite: 429 com frase. Erro: 500 com frase, log só `errInfo` (nunca chave nem nome).
- `Cache-Control: private, no-store`, `noindex`, sem CORS. `/api` fica fora do `proxy.ts`.

| `POST /api/v1/atalhos/parear` | corpo `{"codigo":"bubpar_…"}` ou o código em texto (nunca na URL) | 200: a chave `bub_…` em texto puro (o Atalho salva em arquivo). Vencido/usado/lixo: 400 com frase. Limite por IP. |

## Atalho no iPhone (manual, fase 1)

1. Atalhos → novo Atalho com o nome da frase (ex.: "Agenda de hoje").
2. "Obter Conteúdo do URL": endereço copiado na tela, método GET, cabeçalho `Authorization` = `Bearer <chave>`.
3. "Falar" (já usa o "Conteúdo do URL"). Sem dicionário.

## Atalho pronto "Bubbly" (link do iCloud)

Um Atalho só, com menu (Agenda de hoje, Próxima cliente, Resumo do dia, Agenda de amanhã). Na 1ª vez sem chave salva, lê a Entrada do Atalho ou a área de transferência; se começar com `bubpar_`, faz o POST `/parear` e salva a chave em `Atalhos/bubbly-chave.txt` (iCloud Drive). Depois: lê o arquivo → menu → GET com `Authorization: Bearer` → Falar. Chave inválida: apaga o arquivo. O link é criado à mão no iPhone (Atalhos só são assinados pela Apple) e vai para a variável `SIRI_SHORTCUT_URL` do web. A URL do app fica dentro do Atalho: trocar de domínio = publicar o Atalho de novo.

## Ligações

- **Usa:** appointments (`listDay`), blocks, hours, team (`membershipOf`, `canAs`), dashboard (`untilLabel`), lib/dates.
- **Usado por:** as rotas da API, o app do iPhone ([apps-loja.md](apps-loja.md)) e o [widget](widget.md) (chave de aparelho, limite, `loadRows`).

## Testes

- `tests/unit/atalhos.test.ts` (chave, frases, limite), `tests/db/atalhos.test.ts` (isolamento por estúdio, 401 igual, revogada, último uso, RLS).
- `tests/unit/siri-resume.test.tsx` e `sign-out-device-link.test.tsx` (saída da conta), `password-revokes-siri.test.ts` e `tests/db/change-password.test.ts` (senha trocada).
- `tests/db/siri.test.ts` (chave e rota), `tests/unit/siri-native.test.ts` (texto do Swift e do projeto Xcode: não compila).
