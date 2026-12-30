# Apps da loja (Android e iPhone)

Atualizado em 26/12/2026.

**Em linguagem simples:** são as versões do Bubbly para baixar na Google Play e na App Store. É o mesmo app de sempre dentro de uma casca de celular: o que muda no site chega ao app sozinho, e o app ganha avisos, contatos do celular e vibração.

**Finalidade:** publicar o Bubbly na Google Play e na App Store como casca nativa (Capacitor 8) que carrega o app web publicado. Um código só: mudança na web chega ao app sem passar pela loja. Plano completo: Claude Doc "Bubbly nas lojas: plano Android e iPhone".

## Arquivos
- `mobile/`: projeto Capacitor com dependências próprias (npm, fora do pnpm, do tsconfig e do eslint da raiz).
  - `capacitor.config.json`: `appId` **br.app.bubbly** (não muda depois de publicado), `server.url` = **https://app.bubbly.app.br** (tem de ser o host de `BETTER_AUTH_URL`: o Google só volta para lá; `/api/native-auth/start` no endereço antigo do Railway redireciona para o oficial), `appendUserAgent: "BubblyApp/<versão>"`, splash roxo, barras do sistema.
  - `www/offline.html` (e `index.html`): tela de sem internet ao abrir; o endereço do app está repetido nela.
  - `assets/`: imagens-fonte de ícone e splash, geradas por `pnpm icons:app` (`scripts/app-icons.tsx`). Depois `npm run assets` em `mobile/` gera os tamanhos nativos. O comando reformata o `AndroidManifest.xml`: desfaça essa parte. Trocou o ícone do PWA (`pnpm icons`)? Suba o `?v=` de `src/app/manifest.ts` e do manifest da barbearia, senão o Android fica com o antigo. O splash nativo é roxo liso (#6D4AFF), sem mascote, igual ao primeiro quadro da animação da web (`components/brand/Splash.tsx`), que mostra o mascote escolhido; a capa do bloqueio usa a mesma imagem. O `npm run assets` também refaz ícones e cria `mobile/icons/` e `www/manifest.json`: se só o splash mudou, descarte o resto.
  - `android/`, `ios/` (SPM, sem CocoaPods): projetos nativos gerados por `npx cap add`; refaça `npx cap sync` após mudar config ou plugin.
- `codemagic.yaml` (raiz, 4 workflows): `android-debug` (APK de teste), `android-release` (AAB assinado com a keystore `bubbly_upload`; `versionCode` = número do build do Codemagic, local fica 1; Capacitor 8.6.3) e `ios-testflight` (precisa da conta Apple e da integração "Bubbly App Store Connect" + variável `APP_STORE_APPLE_ID`; envia ao TestFlight) e `ios-check` (só compila o iPhone no simulador, sem assinar nem enviar; disparo à mão). Todos rodam em `mac_mini_m2` (único tipo de máquina do plano grátis, #246); os de Android carregam o grupo de variáveis do Firebase; sem `GOOGLE_SERVICES_JSON` o Android compila mas não registra push.
- Web: `features/install/platform.ts` (`isNativeShell`: user agent com `BubblyApp/`), `useInstall` trata o app da loja como já instalado (não ensina a instalar o PWA).
- **Sem service worker no app (23/12):** `ServiceWorkerRegister` não registra e remove o que existir. No Android, a página que passa pelo service worker chega ao servidor **sem** o `BubblyApp/`, e a login mostrava "Baixe o Bubbly" para quem já estava no app. Regra: o user agent do servidor é só palpite; na tela, use `useNativeShell(palpite)` ou `BrowserOnly`.
- **O app não leva ao site (23/12):** "Voltar ao site" e o selo da loja somem no app; privacidade e termos abrem por cima do app (`NativeBridge` + `native/site-links.ts`, `@capacitor/browser`).
- Web: `features/native/well-known.ts` + rotas `app/.well-known/assetlinks.json` e `app/.well-known/apple-app-site-association` (links do domínio abrem o app). Variáveis no Railway (web): `ANDROID_CERT_SHA256` (impressões SHA-256, vírgula) e `APPLE_TEAM_ID`; sem elas, lista vazia/404. `proxy.ts` deixa `.well-known` passar sem login. O `assetlinks.json` também publica `get_login_creds` (senhas salvas no Google valem no site e no app).

## Login do Google no app (Bloco 2)
O Google não deixa entrar dentro da WebView. Fluxo (`features/native/handoff-core.ts` explica cada passo):
1. `LoginForm` (com `isNativeShell`) chama `google-login.startNativeGoogleLogin`: cria um segredo (verifier) no `localStorage`, abre o navegador do sistema (`@capacitor/browser`) em `/api/native-auth/start?challenge=<sha256>`.
2. `start` guarda o challenge num cookie `bubbly_native_challenge` (Path=/api, 10 min) e manda para o Google pelo Better Auth (`signInSocial`, volta em `/api/native-auth/finish`).
3. `finish` (navegador): gera um token de uso único do Better Auth (plugin `oneTimeToken`, só pelo servidor) para a sessão do navegador, guarda {token, challenge} na tabela `verification` sob o hash de um código aleatório (2 min) e volta ao app por `br.app.bubbly://auth?code=...`. Apaga os cookies do navegador.
4. `NativeBridge` (root layout, só no app) recebe o link (`@capacitor/app` `appUrlOpen`), fecha o navegador e faz POST `/api/native-auth/exchange` {code, verifier}. O servidor consome o código, confere o segredo e abre a sessão (cookie) na WebView.
- Erro na volta do Google com o cookie do challenge: o wrapper de `api/auth/[...all]` manda para `finish?error=CODE`, que volta ao app com o erro (o `/login` do app mostra o texto).
- As rotas `/api/auth/one-time-token/*` respondem 404 pela rede (hook `before` em `lib/auth.ts`); o token nunca sai do servidor.
- Link de volta registrado em `AndroidManifest.xml` (intent-filter `br.app.bubbly://auth`) e `Info.plist` (`CFBundleURLTypes`).
- Testes: `tests/unit/native-handoff.test.ts`, `tests/db/native-auth.test.ts` (Better Auth real no Postgres de teste).
- **Ligar o Google Agenda dentro do app (26/11, #244):** `linkSocial` também não abre na WebView, então Ajustes > Calendários (`GoogleCard`) e o primeiro acesso usam o mesmo desvio: a WebView pede um token de uso único (`native-auth/link-start`), o navegador do sistema o troca por uma sessão curta (`link`), faz o `linkSocial` e volta ao app por `br.app.bubbly://google` (`linked`); a sessão do navegador é apagada no fim. Código em `native/handoff.ts` e `google-login.ts`.
- **Entrar com a Apple** (regra 4.8 da loja): botão no `/login`, desligado até existirem `APPLE_CLIENT_ID` (Services ID), `APPLE_SIGNIN_KEY` (.p8, texto ou base64), `APPLE_SIGNIN_KEY_ID` e `APPLE_TEAM_ID` (web). No app usa o mesmo desvio do Google (`native-auth/start?...&provider=apple`; sem `provider` é o Google). Provedor em `lib/auth.ts`; segredo (JWT de 180 dias, novo a cada partida) e revogação ao excluir a conta em `features/auth/apple.ts`. E-mail oculto da Apple vira conta com endereço `@privaterelay.appleid.com`. Não há botão no convite nem ligação pela tela de Ajustes.

## Contatos do celular
- Clientes > Importar mostra um passo a passo ilustrado de como importar contatos do celular (29/11). Plugin `@capacitor-community/contacts` (8.0.0). Web: `features/native/device-contacts.ts` (`useDeviceContacts` = nativo **e** plugin disponível; APK antigo não mostra o botão), núcleo puro em `device-contacts-core.ts`.
- Usos: Clientes → Importar → "Da agenda do celular" (lê nome, telefones, e-mail → `previewFromDevice` só faz a prévia; grava só o que a pessoa marca) e Nova cliente → "Escolher da agenda do celular" (seletor do sistema).
- Permissões: Android `READ_CONTACTS` + `WRITE_CONTACTS` (o plugin pede as duas no mesmo alias; um só aviso); iPhone `NSContactsUsageDescription`. Negou: toast mandando liberar em Ajustes.
- Lojas: declarar contatos na Segurança dos dados (Play) e na privacidade do app (Apple): coletados só os escolhidos, para cadastro de clientes, sem compartilhar.

## Widget da tela inicial (Android, 15/12)
- Plugin Capacitor **local** (não vem do npm): `BubblyWidget`, em `mobile/android/app/src/main/java/br/app/bubbly/widget/WidgetPlugin.java`, registrado em `MainActivity` **antes** do `super.onCreate`. Web: `features/native/widget.ts` (`widgetPlugin()` é `null` fora do Android e em app antigo sem o plugin, então nada acontece). Ficha completa: [widget.md](widget.md).
- Manifesto: receiver `AgendaWidget` (`exported=false`), service `WidgetSyncJob` (`BIND_JOB_SERVICE`) e permissão `ACCESS_NETWORK_STATE`. Sem permissão nova de dado do usuário.
- **Segurança dos dados (Play):** o aparelho guarda uma chave de leitura do widget (escopo `widget`) e a última agenda (primeiro nome do cliente, serviço, horário) em `SharedPreferences` privado (`bubbly_widget`). Ela fica **fora de qualquer cópia de segurança**: excluída em `backup_rules.xml` (`fullBackupContent`) e em `data_extraction_rules.xml` (nuvem e transferência entre aparelhos). Sai do aparelho só para `GET /api/v1/widget/agenda` no domínio do app: o release só aceita o https do próprio host do app (`server.url`); `http://localhost` e `10.0.2.2` só em build debug. Na declaração de Segurança dos dados, o widget cabe em "dados do app (nomes de clientes cadastrados pela própria usuária), coletados para a função do app, não compartilhados"; **conferir** o texto da declaração antes de publicar o build com o widget. Sair da conta apaga a chave e a agenda do aparelho.
- Lojas: o build com o widget só entra por Codemagic com OK do Fernando. O `android-debug` agora roda `./gradlew testDebugUnitTest` (passo "Testes do widget") antes do `Build`.

## Widget no iPhone: publicar
Extensão própria, então a Apple pede um App ID e um perfil só dela. Sem o perfil, o `ios-testflight` falha na assinatura.
1. Portal da Apple: App ID `br.app.bubbly.widget` (sem capacidade extra).
2. Perfil App Store `bubbly_widget_appstore` para ele, com o certificado `bubbly_distribution`. O perfil do app (`bubbly_appstore_2`) continua valendo.
3. Codemagic: buscar o perfil novo em Code signing identities.
4. Subir `MARKETING_VERSION` nos alvos App e BubblyWidget (iguais) se a versão atual já foi aprovada, e rodar `ios-testflight`.
5. Num iPhone: pôr o widget, marcar um horário e sair do app, sair da conta, trocar de conta.
6. Publicada, atualizar o guia do suporte (`suporte-ia/guia/ajustes.ts`, `widget-android`), que hoje diz que o iPhone não tem widget.

## Bloqueio do app
Pede Face ID, digital, rosto ou a senha do celular para abrir o app e antes de cancelar ou excluir. Desenho: `docs/superpowers/specs/2026-12-26-bloqueio-biometria-design.md`.
- **Plugin local `BubblyLock`** (contrato em `features/native/lock.ts`, cartão `LockCard.tsx` em Ajustes > Este aparelho; também `onboarding/LockScreen.tsx` e `LockInvite.tsx`, ver `perfil-ajustes.md`). Android, em `br/app/bubbly/lock/`: `LockPlugin`, `AppLock` (capa e pedido, ligado ao ciclo de vida na `MainActivity`), `LockPolicy` (5 minutos), `LockStore` (`bubbly_lock`, fora das cópias de segurança), com `androidx.biometric` 1.1.0. iPhone, em `ios/App/App/Lock/`: `LockPlugin.swift` (registrado em `MainViewController`), `AppLock.swift` (avisado pelo `SceneDelegate`), `LockStore.swift` (`UserDefaults`), `NSFaceIDUsageDescription`.
- **Opções** (do aparelho, desligadas no começo): "Ao abrir o app" e "Ao cancelar e excluir". Ligar ou desligar pede confirmação, feita no nativo. Sair da conta, aceitar convite saindo da conta atual e excluir a conta desligam as duas (`resetLock`).
- **Ao abrir:** a capa nativa cobre a página ao abrir do zero e ao voltar depois de 5 minutos ou mais, por relógio que conta o celular dormindo e ignora ajuste de hora. Um pedido automático por vez; cancelou, só pelo botão "Desbloquear".
- **Ninguém fica trancado:** biometria falhou, vale a senha do celular. Celular sem senha desliga o bloqueio sozinho e o cartão pede para criar uma.
- **Pede confirmação** (`confirmIdentity`): cancelar horário (no cartão e nas Últimas ações), venda de pacote e assinatura; encerrar horário fixo e despesa fixa; cancelar a reserva de outra cliente para usar o horário (`ReservedAsk`); excluir cliente (um ou vários), serviço, produto, despesa, categoria, lista de horários, pacote, promoção e a conta; desativar profissional. **Não pede:** remarcar, faltou, concluir, desfazer, liberar bloqueio, tirar da espera, cancelar convite. Sem o plugin (navegador, PWA, app antigo) libera direto.
- **Siri e widget:** as consultas da Siri não abrem o app e seguem respondendo (o Resumo com valores pede o iPhone desbloqueado); "Novo agendamento" abre o app e passa pela capa. O widget do Android continua mostrando o próximo horário.
- **Limites hoje:** no Android 12 ou anterior a lista de apps recentes ainda mostra a agenda; no iPhone, o seletor de apps aberto de dentro do app também (a capa entra quando o app vai para o fundo). É possível, não conferido em aparelho, que no Android 12 ou anterior a agenda apareça por um instante ao voltar depois de 5 minutos, antes da capa. Protege o aparelho, não a conta no servidor. Só funciona com versão nova nas lojas; nas antigas não há cartão.
- **Testado** só em emulador Android 16. O código do iPhone ainda não foi compilado nem testado.

## Levar o Android à loja (22/12/2026, PR 458)
O app Android está publicado (`br.app.bubbly`); quem usa Android no navegador é levado a ele. Desenho: `docs/superpowers/specs/2026-12-22-android-play-store-design.md`.
- **Login:** `features/install/store-gate.ts` (`storeToOffer`, regra pura, roda no servidor em `app/login/page.tsx`) e `StoreGate.tsx` mostram "Baixe o Bubbly" antes do formulário. "Continuar pelo navegador" vale por aba (`sessionStorage` `bubbly:seguir-no-navegador`, com variável do módulo de reserva se o armazenamento falhar). Não aparece: app da loja (`BubblyApp/`), app web aberto pelo ícone (`display-mode: standalone`, escondido por CSS antes do JavaScript), convite de equipe (cookie `INVITE_COOKIE` mora neste navegador) e endereço com `error`, `confirmado`, `esqueci` ou `plano` (pagamento é no navegador). Nesses casos a aba também fica marcada, porque o formulário troca o endereço para `/login` e a tela da loja não pode aparecer na frente do aviso. `criar`, `seg` e `sessao` ainda oferecem a loja.
- **Dentro do sistema:** `InstallGuide` (folha e botão da login), `EntryFlow` (`InstallScreen`) e `ProfessionalSetupFlow` mostram o selo (`PlayBadge`) no lugar do passo a passo do Android, inclusive no navegador do Instagram. Nos ajustes, computador: selo + passos do iPhone. Na login, abaixo de "Criar conta" fica só o botão dos passos (nada no Android); o selo mora no fim da página (`login/page.tsx`, depois de Voltar ao site/Privacidade/Termos), em computador e Android; o iPhone só tem selo com a App Store ligada (`loginBadges`). `features/install/store.ts` guarda os endereços das lojas e `storeFor`, o único lugar que diz qual loja vale em cada aparelho.
- **Site:** Entrar, Testar grátis e Começar grátis seguem para a login em qualquer aparelho; no Android a login mostra "Baixe o Bubbly" (StoreGate). Selo oficial em `a.play` só no rodapé das quatro páginas (decisão de 22/12: "escondidinho", fora do topo e da chamada final). Detalhes em `site/README.md`.
- Links do cliente final (`/s/`, `/p/`, `/c/`, `/mapa/`) e `/convite/` nunca levam à loja.

## Levar o iPhone à App Store (24/12/2026, desligado)
O mesmo caminho do Android, atrás de uma chave. Desenho: `docs/superpowers/specs/2026-12-24-app-store-iphone-design.md`.
- **Chave:** `live` em `features/install/app-store.json`, lida pelo app e pelo gerador do site. Está `false`: nada muda para ninguém.
- **Ligada:** iPhone no navegador vê "Baixe o Bubbly" com o selo da Apple (`AppStoreBadge`), com as mesmas exceções do Android mais `navigator.standalone`. No fim da login, iPhone vê o selo da Apple e computador vê os dois. Dentro do sistema (folha e botão de instalar, fim da entrada, cadastro do profissional) o selo entra no lugar de "Adicionar à Tela de Início". O guia do suporte passa a ensinar a App Store. O site mostra o selo no rodapé das 13 páginas.
- **Como ligar:** (1) conferir que `https://apps.apple.com/br/app/id6851317208` abre (em 24/12 respondia 404); (2) `live: true`; (3) `pnpm site:paginas`; (4) testes; (5) PR.
- iPad recente se apresenta como Mac: não vê a pergunta e vê os dois selos no fim da login.

## Versão mínima da loja
`MIN_ANDROID_BUILD` (`features/native/store-version.ts`) é o menor `versionCode` aceito; o app abaixo dele mostra "Atualize o Bubbly" (`StoreUpdateNotice`, no root layout), com "Atualizar" (Play Store) e "Agora não" (volta no dia seguinte, fuso de São Paulo). Não trava o app. Está em **4** (publicada em 15/12, já com o widget); 0 desliga o aviso. O código vem da web e o `@capacitor/app` já está nos apps instalados, então vale também para eles. APK local (versionCode 1) e versão ilegível nunca incomodam.
Quando algo de `mobile/` que afeta o Android entra na main, `.github/workflows/loja.yml` abre a tarefa "Publicar versão nova na Play Store" (atribuída ao Fernando; se já houver uma aberta, comenta nela). Passos:
1. Gerar o pacote no Codemagic (`android-release`).
2. Enviar à Play Console.
3. Esperar a versão ficar disponível na loja.
4. Subir `MIN_ANDROID_BUILD` para o número publicado, num PR pequeno. Subir antes faria a pessoa tocar em "Atualizar" sem ter o que atualizar.
5. Fechar a tarefa.
O disparo real do workflow só acontece na próxima mudança em `mobile/` que entrar na main.

## Avisos nativos (Bloco 3)
- Plugin `@capacitor/push-notifications`. Cliente: `features/native/push.ts` (`registerNativePush`, canal Android "avisos"), tela `features/push/NativePushToggle.tsx` (Ajustes > Notificações escolhe sozinho entre Web Push e nativo).
- Servidor: `push/fcm.ts` (FCM HTTP v1, conta de serviço) e `push/apns.ts` (HTTP/2, chave .p8). Inscrição na mesma `push_subscriptions`, endpoint `fcm:<token>` ou `apns:<token>` (sem migration).
- Toque no aviso: `NativeBridge` abre `data.url` (só caminho interno, `safeAppPath`).
- Env (web **e** worker): `FCM_SERVICE_ACCOUNT` (JSON ou base64); `APNS_KEY` (.p8), `APNS_KEY_ID`, `APPLE_TEAM_ID`, `APNS_SANDBOX=1` só para build de desenvolvimento. Sem a env, a tela mostra "chegam em breve".
- Build: `google-services.json` no Codemagic (`GOOGLE_SERVICES_JSON` base64); sem ele o Android compila mas não registra. iPhone: `App.entitlements` (aps-environment) + capacidade Push no App ID.

## Cara de app (Bloco 4)
- Voltar do Android (`NativeBridge` + `native/back.ts`): fecha a folha/diálogo aberto (Escape), senão volta a página, senão minimiza.
- Vibração (`native/haptics.ts`, `@capacitor/haptics`): toasts de sucesso, aviso e erro; só no app.

## Build local (Windows)
- JDK 21 (Capacitor 8 exige; o JDK 17 do PC não serve): `$env:JAVA_HOME` apontando para um JDK 21.
- `cd mobile; npx cap sync android; cd android; .\gradlew.bat assembleDebug` → `android/app/build/outputs/apk/debug/app-debug.apk`.
- iPhone só no Codemagic (sem Mac).

## Cuidados
- Android pede só `ACCESS_COARSE_LOCATION` (30/11): o app só usa cidade/estado (clima e feriados, `enableHighAccuracy: false`). Não volte com `ACCESS_FINE_LOCATION`: o Play exige declaração de por que a exata é necessária.
- Regra de loja: no app do **iPhone e iPad** nenhuma tela mostra preço do Bubbly nem convida a assinar (Apple 3.1.1 e 3.1.3); a assinatura fica no site. Quem decide é `isIosStoreApp` / `useIosStoreApp` (`features/install`), com o palpite do servidor de `iosStoreRequest()` nas telas de primeira pintura. "Meu plano" vira `billing/ui/StorePlan.tsx`; avisos no celular de teste e cobrança são neutros para todos. Tela nova que fale de preço ou assinatura do Bubbly precisa desse corte. Navegador, PWA e Android seguem com preço.
- Web Push não funciona na WebView do iPhone: no app o push é sempre nativo.
- Teclado: a WebView não é o Safari; conferir as regras de teclado do iPhone (`KeyboardWatcher`) no TestFlight antes de mexer.
- Segredos de assinatura (.p8, keystore) só no Codemagic; `.gitignore` de `mobile/` barra `*.jks`, `*.p8`, `*.p12`.
- O ícone e o login do app das lojas seguem a Bolha mesmo para barbearia (o Topete só vale no PWA, ver [perfil-ajustes.md](perfil-ajustes.md)).
- O Android já está em produção na Play Store; o iPhone ainda só em TestFlight. Mudança em `mobile/` só chega ao Android com versão nova da loja (ver Versão mínima); o resto chega sozinho pelo deploy da web.
