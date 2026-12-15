# Apps da loja (Android e iPhone)

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** são as versões do Bubbly para baixar na Google Play e na App Store. É o mesmo app de sempre dentro de uma casca de celular: o que muda no site chega ao app sozinho, e o app ganha avisos, contatos do celular e vibração.

**Finalidade:** publicar o Bubbly na Google Play e na App Store como casca nativa (Capacitor 8) que carrega o app web publicado. Um código só: mudança na web chega ao app sem passar pela loja. Plano completo: Claude Doc "Bubbly nas lojas: plano Android e iPhone".

## Arquivos
- `mobile/`: projeto Capacitor com dependências próprias (npm, fora do pnpm, do tsconfig e do eslint da raiz).
  - `capacitor.config.json`: `appId` **br.app.bubbly** (não muda depois de publicado), `server.url` = **https://app.bubbly.app.br** (tem de ser o host de `BETTER_AUTH_URL`: o Google só volta para lá; `/api/native-auth/start` no endereço antigo do Railway redireciona para o oficial), `appendUserAgent: "BubblyApp/<versão>"`, splash roxo, barras do sistema.
  - `www/offline.html` (e `index.html`): tela de sem internet ao abrir; o endereço do app está repetido nela.
  - `assets/`: imagens-fonte de ícone e splash, geradas por `pnpm icons:app` (`scripts/app-icons.tsx`). Depois `npm run assets` em `mobile/` gera os tamanhos nativos.
  - `android/`, `ios/` (SPM, sem CocoaPods): projetos nativos gerados por `npx cap add`; refaça `npx cap sync` após mudar config ou plugin.
- `codemagic.yaml` (raiz, 3 workflows): `android-debug` (APK de teste), `android-release` (AAB assinado com a keystore `bubbly_upload`; `versionCode` = número do build do Codemagic, local fica 1; Capacitor 8.6.3) e `ios-testflight` (precisa da conta Apple e da integração "Bubbly App Store Connect" + variável `APP_STORE_APPLE_ID`; envia ao TestFlight). Os três rodam em `mac_mini_m2` (único tipo de máquina do plano grátis, #246) e carregam o grupo de variáveis do Firebase; sem `GOOGLE_SERVICES_JSON` o Android compila mas não registra push.
- Web: `features/install/platform.ts` (`isNativeShell`: user agent com `BubblyApp/`), `useInstall` trata o app da loja como já instalado (não ensina a instalar o PWA).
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
- Ainda não: Sign in with Apple (depende da conta Apple; planejado, não está no código).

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
- Regra de loja: o app **não vende nada** (sem preço, botão de assinar ou link de pagamento) quando `isNativeShell`; assinatura só no site (Apple 3.1.3(f)). **Atenção:** a cobrança do Bubbly não existe no código (ver [plataforma.md](plataforma.md)); a decisão de 16/11 de cobrança híbrida (compra dentro do app pela Apple/Google, mais cara, + site com Mercado Pago) muda esta regra quando o billing chegar; até lá ela vale como está.
- Web Push não funciona na WebView do iPhone: no app o push é sempre nativo.
- Teclado: a WebView não é o Safari; conferir as regras de teclado do iPhone (`KeyboardWatcher`) no TestFlight antes de mexer.
- Segredos de assinatura (.p8, keystore) só no Codemagic; `.gitignore` de `mobile/` barra `*.jks`, `*.p8`, `*.p12`.
- O ícone e o login do app das lojas seguem a Bolha mesmo para barbearia (o Topete só vale no PWA, ver [perfil-ajustes.md](perfil-ajustes.md)).
- Só teste (TestFlight e teste fechado) até o lançamento público (regra do usuário, 16/11/2026).
