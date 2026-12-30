# Widget "Próximo horário" (Android e iPhone)

Na main e publicado na Play Store desde a versão 4 do app (15/12).

**Em linguagem simples:** um quadradinho na tela inicial do Android que mostra o próximo cliente, o horário e quantos faltam hoje, sem abrir o app. Só lê a agenda; tocar nele abre `/agenda`. Existe só nos apps da loja: no Android desde a versão 4; no iPhone, na próxima versão (ver "iPhone" abaixo). PWA e app antigo não têm.

**Finalidade:** a profissional vê o próximo atendimento de relance. O servidor entrega hoje e amanhã já formatados; o Android guarda a última agenda e recalcula a tela sozinho, sem rede, a cada virada de horário.

## Aviso no primeiro acesso

A última tela da entrada (`InstallScreen` em `onboarding/EntryFlow.tsx`) e o "Tudo pronto" do profissional (`ProfessionalSetupFlow`) ensinam a pôr o widget quando o aparelho tem o plugin (`native/use-widget-steps.ts`, passos de cada celular em `native/widget-hint.ts`). No Android pelo navegador, uma linha sob o selo da Play Store diz que pelo app o próximo horário fica na tela. No iPhone pelo navegador não se promete widget: só o ícone na tela inicial.

## Arquivos

- Banco: `db/migrations/0146_widget_token_scope.sql` e `db/schema.ts` (escopo `widget` em `api_tokens`).
- `features/widget/core.ts` (puro): `buildWidgetPayload(rows, now, turnos)`. Payload `{ v: 1, visto, vistoEm, dias: [hoje, amanhã] }`; cada dia tem `de`, `ate` (ms) e `itens` com `i`, `f`, `hora`, `fim`, `cliente` (só o primeiro nome), `servico`, `aberto`. **Nunca** sobrenome, telefone, valor, observação ou id. `no_show` fica de fora. O dia leva também `turno` (`i`, `f`, `livres`: expediente e horários livres do dia inteiro, de `features/atalhos/livres.ts`, a mesma conta da Siri), que só o iPhone usa; falta sem expediente ou quando o login vê mais de um profissional ativo.
- `features/widget/server.ts`: `issueWidgetToken`, `revokeWidgetToken` (os dois sobre `features/atalhos/device-key.ts`), `handleWidget` (casca da rota).
- `features/widget/actions.ts` (server actions): `linkWidget` (emite a chave, devolve só aí) e `unlinkWidget(token)` (revoga).
- `app/api/v1/widget/agenda/route.ts`: `GET`, `Authorization: Bearer bub_...`.
- `features/native/widget-core.ts` (`syncWidget`, puro), `widget.ts` (`widgetPlugin()`), `WidgetLink.tsx` (montado no layout `(app)`), `use-device-link.ts` (comum à Siri; confere de novo ao voltar para a frente): ligam o aparelho à conta aberta. `SignOutButton`, `DeleteAccountSheet` e o convite em outro e-mail chamam o desligar (`device-link.ts`, junto com a Siri); enquanto a conta sai, `syncWidget` não religa.
- `mobile/android/app/src/main/java/br/app/bubbly/widget/`: `WidgetPlugin` (plugin Capacitor local `BubblyWidget`: `status`, `link`, `unlink`), `WidgetStore` (SharedPreferences `bubbly_widget`), `WidgetAgenda` e `WidgetView` (regra pura do que mostrar), `WidgetHttp` (busca e decide), `WidgetSyncJob` (JobScheduler), `AgendaWidget` (receiver, alarme), `WidgetRenderer` (RemoteViews). Recursos em `res/` (4 layouts, drawables, `values-night`, `xml/` e `xml-v36/`, prévia `widget_preview.webp`).
- `MainActivity.java`: `registerPlugin` antes do `super` e `refreshNow` em `onStop`.

## iPhone

Mesmos textos, regras e servidor do Android, em Swift. **Mudou regra ou texto em `WidgetView.java`, mude `WidgetState.swift`** (e os dois testes).

- **Extensão** `mobile/ios/App/BubblyWidget/` (`br.app.bubbly.widget`, iOS 15+): `WidgetAgenda` (payload), `WidgetState` (o que mostrar e quando muda), `WidgetClient` (busca, decide, guarda a última agenda com o dono), `WidgetScreens` (SwiftUI: pequeno, médio, grande), `BubblyWidget` (linha do tempo).
- **Linha do dia** (`DayBar`, desde 30/12): no médio e no grande, o dia em uma barra (atendidos, próximos, livres em verde, risco do agora) e o botão + (`br.app.bubbly://novo`). Sem `turno`, o médio e o grande mostram a lista. O pequeno mostra só o próximo, com avanço e contagem na última hora; a contagem anda sozinha a partir do iOS 18, antes disso aparece "Faltam 4 hoje". Agenda velha não tem contagem. O risco e o avanço andam a cada 5 min nas próximas 2 horas e depois a cada 30.
- **App** `mobile/ios/App/App/Widget/`: `WidgetPlugin` (`BubblyWidget`, mesmo contrato) e `WidgetStore` (chave no Keychain do grupo `br.app.bubbly.shared`, que a extensão também lê; sem App Group). Reinstalou: sem a marca `widget_ligado` no `UserDefaults`, a chave antiga é apagada ao abrir o app.
- **Atualização:** ao ir para o fundo (`SceneDelegate`), ao ligar e desligar, e um pedido a cada 30 min (o iPhone decide). As viradas de horário e de dia já vão prontas na linha do tempo, então funcionam sem internet.
- **Bloqueado:** nome, serviço e rodapé são `privacySensitive`. Fora da tela bloqueada.
- **Testes:** `BubblyWidgetTests` (casos do `WidgetViewTest.java`, resposta do servidor, linha do tempo e imagens). Rodam num Mac do GitHub (`.github/workflows/ios.yml`), que também compila o app. As imagens saem no artefato `widget`.
- **Não testado:** iPhone de verdade (Keychain compartilhado, toque, atualização pelo sistema).

## Chave e escopo

- Tabela `api_tokens`, escopo **`widget`**, `user_id` preenchido. Máximo de 3 ativas por usuário (`MAX_DEVICE_TOKENS`, por escopo, em `features/atalhos/device-key.ts`, que a chave da Siri também usa); as mais antigas são desligadas ao emitir (trava `pg_advisory_xact_lock` por usuário).
- Isolamento: a rota só aceita escopo `widget`; as rotas `/api/v1/atalhos/*` só aceitam `read` (ver [atalhos.md](atalhos.md)). Uma chave nunca serve no lugar da outra.
- A cada GET: limite por IP, chave, limite por chave, `membershipOf(userId)` (se saiu do estúdio, desligado), consulta por `withTenant`. Sem chave, chave errada, revogada, escopo errado ou sem vínculo: sempre o mesmo `401 {"erro":"desligado"}`. Limite: 429. Erro: 500 sem detalhe. Nunca loga chave nem nome. `Cache-Control: private, no-store`.
- A chave fica só no aparelho (SharedPreferences privado), nunca no localStorage da WebView.

## Regra do filtro por profissional

Vínculo do login com profissional **ativa**: só a agenda dela. Dona ou gerente sem profissional, ou com a profissional desativada: todas as agendas do estúdio. Reavaliado a cada busca.

## O que o widget mostra (`WidgetView`)

Estados: PRÓXIMO, AGORA, ÚLTIMO DO DIA, LIVRE, TUDO ATENDIDO, vazio e SIGNED_OUT ("Entre para ver sua agenda", botão abre o app). Regras testadas: dois atendimentos ao mesmo tempo (o em andamento não entra em "Depois"); virada do dia sem internet ("amanhã" vira "hoje"); dois dias depois não mostra agenda velha; "Visto às X" quando passou de 60 min sem sincronizar ("Visto ontem" se antes da meia-noite). Textos em pt-BR, sem contagem tipo "em 12 min". Fonte do sistema em negrito. Bolha só em largura >= 250 dp. Tamanhos pequeno, médio e grande; claro e escuro. Fora da tela bloqueada (`home_screen|not_keyguard`).

## Atualização

- Job periódico a cada 30 min (`JobScheduler`, id 4101, exige rede) e job imediato (id 4102).
- Alarme inexato (`AlarmManager.set`, RTC) na próxima virada de horário: redesenha com o payload guardado, sem rede.
- `refreshNow` em `MainActivity.onStop` (marcou algo e foi para a tela inicial: o widget atualiza em segundos), em `onUpdate` do widget e ao entrar/sair da conta (`link`/`unlink`).
- `WidgetHttp.decide`: 200 com JSON válido grava; 200 em HTML (Wi-Fi com página de login), vazio, 302/429/500 e 401 que não seja `{"erro":"desligado"}` mantêm a última agenda; só o 401 `desligado` limpa o aparelho. Corpo máximo 256 KB, sem redirect, 10 s.
- Sair da conta durante uma busca: a resposta atrasada não regrava (`savePayloadIf` compara a chave capturada antes).
- Troca de conta: o plugin apaga a agenda da anterior; se emitir a chave nova falhar, o widget fica desligado.

## Ligações

- **Usa:** atalhos (`device-key.ts`: emitir, desligar e resolver a chave; `loadRows`, `allowIp`, `OPEN`, `firstName`, `spokenTime`), lib/dates, `@capacitor/app` (`appUrlOpen` abre `/agenda`).
- **Usado por:** os apps da loja ([apps-loja.md](apps-loja.md)).

## Testes

- `tests/unit/widget.test.ts` (payload), `tests/unit/widget-link.test.ts` (`syncWidget`), `tests/db/widget.test.ts` (emitir, revogar, escopos, isolamento, filtro, rota), `writable-guard.test.ts`.
- Java (JUnit 4, `gradlew testDebugUnitTest`, roda no Codemagic `android-debug`): `WidgetStoreTest`, `WidgetViewTest` (31), `WidgetHttpTest`. Única dependência nova, de teste: `org.json:json:20250517`.

## Não testado

Provado só no emulador API 36. **Não testado:** API 24-30 (e o seletor de widgets nelas); modo avião real (simulado tirando o `adb reverse` e envelhecendo `vistoEm`); revogação (`revoked_at`) de ponta a ponta ao sair da conta (o build local não tem Firebase e o `PushNotifications.unregister` derruba o app antes); SIGNED_OUT no escuro. Ao trocar de conta a chave anterior só é descartada no aparelho, não revogada no servidor (sai sozinha pelo limite de 3). `force-stop` cancela jobs e toques até o app abrir de novo.

## Pendências conhecidas

- Chaves órfãs: trocar de conta ou reinstalar não revoga a chave antiga no servidor; o limite de 3 por usuário contém. Follow-up: `DELETE` autenticado pela própria chave.
- A chave do widget não expira nem é revogada ao trocar a senha (follow-up).
- Builds debug do Capacitor podem registrar os argumentos das chamadas de plugin no log: não distribuir o APK debug.
- `link` só aceita o https do próprio host do app (`WidgetHttp.trustedBase`); `http://localhost` e `10.0.2.2` apenas em build debug.
- Visual do iPhone (28/12): Liquid Glass desenhado em `WidgetScreens.swift` (`Glass`: corpo translúcido, cor na borda e fio de luz), vale do iOS 15 em diante. Em Claro ou Tonalizado (`widgetRenderingMode`) o iPhone põe o vidro dele no fundo e entra a paleta `tinted`, só com brancos. A Bolha sai de `pnpm icons:app` nos dois celulares: mudou o rosto em `Rostos.tsx`, rode de novo.
