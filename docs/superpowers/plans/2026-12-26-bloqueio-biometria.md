# Bloqueio por biometria Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** no app da loja, pedir Face ID, digital, rosto ou senha do celular ao abrir e antes de cancelar e excluir, quando a pessoa ligar.

**Architecture:** um plugin Capacitor local, `BubblyLock`, guarda as duas escolhas no aparelho, cobre a WebView com uma capa nativa e chama a confirmação do sistema. O web só mostra o cartão em Ajustes e chama `confirmIdentity()` antes das ações. Fora do app, ou em app sem o plugin, `confirmIdentity()` devolve `true`.

**Tech Stack:** Next.js 16, Vitest, Capacitor 8.6.3, Swift 5 + LocalAuthentication, Java + androidx.biometric 1.1.0, Codemagic.

**Spec:** `docs/superpowers/specs/2026-12-26-bloqueio-biometria-design.md`

## Global Constraints

- Android `minSdk` 24 e iOS 15.0 não mudam. Única dependência nova: `androidx.biometric:biometric:1.1.0`.
- Autenticação: iOS `.deviceOwnerAuthentication`; Android `BIOMETRIC_WEAK | DEVICE_CREDENTIAL` (`BIOMETRIC_STRONG | DEVICE_CREDENTIAL` não vale no Android 10 ou anterior). Com essa combinação não se define botão negativo.
- Carência de 5 minutos (300 000 ms), medida por relógio que conta o celular dormindo e não muda com o ajuste de hora: Android `SystemClock.elapsedRealtime()`, iOS `clock_gettime_nsec_np(CLOCK_MONOTONIC_RAW)`.
- Tela: ler `docs/regras-ui.md`. Textos pt-BR, gênero neutro. Nada de biometria em log.
- Branch `claude/biometria-app`, worktree `Projetos\ayumi-biometria`, empilhada em `claude/siri-plano` (PR 557). Não editar o worktree `ayumi-siri`. Depois do merge do 557: `git rebase --onto origin/main <último commit da Siri> claude/biometria-app` e o PR passa a apontar para a main.
- **O envio 1.0 à Apple está em andamento.** Nada aqui reenvia, cancela ou troca esse envio. Merge, build de loja e envio só com OK direto do Fernando.
- Execução e revisão em Sonnet.

## Review Focus

1. **Cancelar o Face ID:** no iPhone a tela volta a ficar ativa e o pedido poderia reabrir sem parar. Pede uma vez por bloqueio; depois, só pelo botão (Tasks 4 e 5, roteiro 3).
2. **Sair da conta sem internet:** a saída falha e a conta continua aberta; o bloqueio não pode ter sido desligado (teste na Task 1).
3. **Senha do celular retirada com o bloqueio ligado:** o app abre e o bloqueio se desliga, em vez de trancar (testes na Task 4, roteiro 6).
4. **Relógio do celular adiantado ou atrasado:** não pula nem força o bloqueio (teste na Task 4).
5. **Toque duplo em Excluir com o pedido aberto:** um pedido e uma exclusão só (teste na Task 1).

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/features/native/lock.ts` (novo) | ponte com o plugin, `confirmIdentity`, `resetLock` |
| `src/features/native/LockCard.tsx` (novo) | cartão e folha em Ajustes |
| 14 telas da Task 2 | chamam `confirmIdentity` |
| `mobile/android/app/src/main/java/br/app/bubbly/lock/` (novo) | `LockPolicy`, `LockStore`, `AppLock`, `LockPlugin` |
| `mobile/ios/App/App/Lock/` (novo) | `LockStore.swift`, `AppLock.swift`, `LockPlugin.swift` |

---

### Task 1: Ponte web e `confirmIdentity`

**Files:** Create `src/features/native/lock.ts`, `tests/unit/lock.test.ts`. Modify `src/components/nav/SignOutButton.tsx`, `src/features/salon/DeleteAccountSheet.tsx`.

**Interfaces, Produces:**
```ts
export type LockStatus = {
  available: boolean;                      // o celular tem senha
  kind: "face" | "touch" | "generic";      // Face ID, Touch ID, Android ou só senha
  open: boolean;
  actions: boolean;
};
export type LockPlugin = {
  status(): Promise<LockStatus>;
  /** O nativo confirma a pessoa antes de gravar. ok=false: não confirmou, nada mudou. */
  setOptions(o: { open: boolean; actions: boolean }): Promise<{ ok: boolean }>;
  /** Com `actions` desligado o nativo responde ok=true sem perguntar. */
  confirm(o: { reason: string }): Promise<{ ok: boolean }>;
  reset(): Promise<void>;
};
export function lockPlugin(): LockPlugin | null;   // null fora do app ou sem o plugin "BubblyLock"
export async function confirmIdentity(reason: string): Promise<boolean>;
export async function resetLock(): Promise<void>;  // nunca lança
```

- [ ] **Step 1: Testes que falham** (mock de `@capacitor/core` como em `widget-link.test.ts`):
  - sem app nativo e em app sem o plugin: `confirmIdentity("x")` é `true` e `confirm` não é chamado;
  - `confirm` devolve `{ ok: false }`: `false`, sem toast;
  - `confirm` lança: `false` e `notify.problem("Não deu para confirmar", "Tente de novo.")`;
  - duas chamadas ao mesmo tempo: `confirm` é chamado uma vez, a primeira recebe o resultado e a segunda recebe `false`;
  - `signOutAndReload` com `authClient.signOut` falhando: `reset` não é chamado; com sucesso, é chamado uma vez antes de `location.replace`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/lock.test.ts`. Esperado: FAIL, módulo não existe.
- [ ] **Step 3: Implementar.** `resetLock()` entra em `signOutAndReload` depois do teste de `res.error`, e em `DeleteAccountSheet.confirm` depois de `deleteAccount` dar certo. Não vai em `unlinkDeviceOnSignOut`, que roda antes de saber se a saída funcionou.
- [ ] **Step 4:** mesmo comando: PASS. Commit `feat(bloqueio): ponte com a confirmação do celular`.

---

### Task 2: Confirmação antes de cancelar e excluir

**Files:** Modify os arquivos da tabela. Test `tests/unit/lock-actions.test.tsx`.

**Interfaces, Consumes:** `confirmIdentity(reason)`.

A chamada é a primeira linha da função, antes de `setBusy`, `start`, fechar folha ou esconder item: `if (!(await confirmIdentity("…"))) return;` (ou `return false` onde a função devolve boolean). "Tentar de novo" de um erro passa pela mesma função e pede outra vez.

| Arquivo | Onde | `reason` |
|---|---|---|
| `appointments/AppointmentCard.tsx` | os dois botões "Cancelar horário", antes de `setAsking(false)`; não em `change`, que também desfaz | Cancelar o horário |
| `fixed-slots/FixedSheets.tsx` | `end` | Encerrar o horário fixo |
| `wallet/ui/PackagePayBadge.tsx` | "Sim, cancelar"; não em `run`, usado por outras ações | Cancelar a venda |
| `billing/ui/CancelFlow.tsx` | `cancel`, depois do teste de `busy` e `reason` | Cancelar a assinatura |
| `clients/ClientRow.tsx` | `DeleteSheet.confirm` | Excluir o cliente |
| `clients/BulkSelect.tsx` | `confirm` | Excluir os clientes |
| `services/ServicesCatalog.tsx` | `remove` | Excluir o serviço |
| `products/ui/ProductSheet.tsx` | `remove` | Excluir o produto |
| `finance/EditExpenseSheet.tsx` | `remove` | Excluir a despesa |
| `finance/CategoryField.tsx` | `confirmDelete` | Excluir a categoria |
| `hours/CustomSheet.tsx` | `remove` | Excluir a lista de horários |
| `wallet/OfferControls.tsx` | `onConfirm` | Excluir o pacote / Excluir a promoção (por `isPkg`) |
| `team/ProfessionalSheet.tsx` | `deactivate` | Desativar o profissional |
| `salon/DeleteAccountSheet.tsx` | `confirm` | Excluir a conta |

- [ ] **Step 1: Testes que falham**, com `@/features/native/lock` simulado:
  - para cada arquivo da tabela, o texto-fonte contém `confirmIdentity(` (tabela `it.each`, garante que nenhum fique de fora);
  - `DeleteSheet` com `confirmIdentity` → `false`: `deleteClient` não é chamado e a folha continua aberta; com `true`: chamado uma vez;
  - `AppointmentCard`: cancelar com `false` não chama `updateStatus` e a pergunta continua aberta; Desfazer e Concluir não chamam `confirmIdentity`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/lock-actions.test.tsx`: FAIL.
- [ ] **Step 3: Implementar** pela tabela.
- [ ] **Step 4:** `pnpm test && pnpm typecheck && pnpm lint`: PASS. Commit `feat(bloqueio): confirmar antes de cancelar e excluir`.

---

### Task 3: Cartão em Ajustes

**Files:** Create `src/features/native/LockCard.tsx`, `tests/unit/lock-card.test.tsx`. Modify `src/app/(app)/ajustes/page.tsx` (depois de `UpdateButton`), `src/features/search/catalog.ts`.

**Interfaces:** Consumes `lockPlugin()`, `Switch`, `sheetClass`, `useSheetSide`. Produces `LockCard()`.

Textos: título "Bloqueio do app"; estado "Desligado" ou "Ligado"; sem senha no celular, "Crie uma senha no celular para usar". Folha: "Ao abrir o app" / "Pede de novo depois de 5 minutos fora"; "Ao cancelar e excluir" / "Horários, clientes, serviços e outros"; rodapé "A Bubbly não recebe seu rosto nem sua digital. Quem confirma é o celular." Nome por `kind`: `face` "Face ID", `touch` "Touch ID", `generic` "Digital, rosto ou senha do celular".

- [ ] **Step 1: Testes que falham:** sem plugin não renderiza nada; `available: false` mostra o texto e não abre a folha; ligar "Ao abrir o app" chama `setOptions({ open: true, actions: false })`; `{ ok: false }` deixa o interruptor como estava; ao voltar para o app (`visibilitychange`) lê `status` de novo.
- [ ] **Step 2:** `pnpm vitest run tests/unit/lock-card.test.tsx`: FAIL.
- [ ] **Step 3: Implementar.** Na busca, só acrescentar ao item `ajustes` as palavras `"face id"`, `"digital"`, `"biometria"`, `"bloquear app"`.
- [ ] **Step 4:** testes, `typecheck` e `lint`: PASS. Conferir o cartão em 375 px e no desktop com o plugin simulado. Commit `feat(bloqueio): cartão em Ajustes`.

---

### Task 4: Android

**Files:** Create em `mobile/android/app/src/main/java/br/app/bubbly/lock/`: `LockPolicy.java`, `LockStore.java`, `AppLock.java`, `LockPlugin.java`; `mobile/android/app/src/test/java/br/app/bubbly/lock/LockPolicyTest.java`. Modify `MainActivity.java`, `app/build.gradle`, `variables.gradle` (`androidxBiometricVersion = '1.1.0'`), `res/xml/backup_rules.xml`, `res/xml/data_extraction_rules.xml`.

**Interfaces, Produces:**
- `LockPolicy.GRACE_MS = 300_000L`; `static boolean shouldLock(boolean open, boolean secure, long leftAt, long now)`, com `leftAt = -1` para app aberto do zero
- `LockStore`: `boolean open()`, `boolean actions()`, `void save(boolean open, boolean actions)`, `void clear()`, em `SharedPreferences` `bubbly_lock`
- `AppLock(BridgeActivity)`: `void onCreate()`, `void onStart()`, `void onStop()`, `void authenticate(String reason, Consumer<Boolean> done)`
- `LockPlugin`, nome `BubblyLock`, com o contrato da Task 1 e `kind` sempre `generic`

- [ ] **Step 1: Testes que falham:**
```java
assertTrue(LockPolicy.shouldLock(true, true, -1, 10));             // aberto do zero
assertFalse(LockPolicy.shouldLock(true, true, 1_000, 300_999));    // voltou antes de 5 min
assertTrue(LockPolicy.shouldLock(true, true, 1_000, 301_000));     // 5 min cravados
assertFalse(LockPolicy.shouldLock(false, true, -1, 10));           // desligado
assertFalse(LockPolicy.shouldLock(true, false, -1, 10));           // celular sem senha
assertTrue(LockPolicy.shouldLock(true, true, 5_000, 1_000));       // relógio voltou: aparelho reiniciou
```
- [ ] **Step 2:** `cd mobile; npm ci; npx cap sync android; cd android; .\gradlew.bat testDebugUnitTest` com JDK 21: FAIL.
- [ ] **Step 3: `LockPolicy` e `LockStore`.** `secure` vem de `KeyguardManager.isDeviceSecure()`. Se for falso com algo ligado, `clear()`. Excluir `bubbly_lock.xml` das cópias de segurança, ao lado de `bubbly_widget.xml`.
- [ ] **Step 4: `AppLock`.** Capa = `FrameLayout` com `@drawable/splash`, fundo `#6D4AFF` e botão "Desbloquear", posta com `addContentView` logo após `super.onCreate`, antes de a página carregar. Com a capa visível:
  - a WebView fica `IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS`;
  - um `OnBackPressedCallback`, acrescentado ao cobrir e retirado ao liberar, chama `moveTaskToBack(true)`;
  - o pedido abre uma vez no `onStart`; depois de cancelar, só pelo botão.
  - `authenticating` ligado faz `onStop` e `onStart` não contarem, porque a senha do celular pode abrir outra tela.
  - Com `open` ligado e Android 13 ou mais novo, `setRecentsScreenshotEnabled(false)`; desligado, `true`.
- [ ] **Step 5: `LockPlugin`.** Registrar em `MainActivity` antes de `super.onCreate`, junto do `WidgetPlugin`; `onStop` mantém o `WidgetSyncJob`. `setOptions` confirma antes de gravar. `confirm` com `actions` desligado ou celular sem senha: `ok: true`. Pedido já aberto: `ok: false`.
- [ ] **Step 6:** `.\gradlew.bat testDebugUnitTest assembleDebug`: PASS e APK gerado. No emulador com senha e digital simulada (`adb -e emu finger touch 1`): abrir, cancelar, desbloquear, botão voltar, 5 minutos, aviso tocado com o app bloqueado. Commit `feat(bloqueio): Android`.

---

### Task 5: iPhone (depois da Task 4 do plano da Siri)

Usa `MainViewController.swift`, o grupo no `pbxproj` e o workflow `ios-check`, criados lá. Antes: `git fetch` e trazer `claude/siri-plano` para esta branch.

**Files:** Create em `mobile/ios/App/App/Lock/`: `LockStore.swift`, `AppLock.swift`, `LockPlugin.swift`; `tests/unit/lock-native.test.ts`. Modify `SceneDelegate.swift`, `Siri/MainViewController.swift`, `Info.plist`, `project.pbxproj`.

**Interfaces, Produces:**
- `enum LockStore`: `static var open: Bool`, `static var actions: Bool`, `static func save(open: Bool, actions: Bool)`, `static func clear()`, em `UserDefaults` (`lock_open`, `lock_actions`)
- `final class AppLock` com `static let shared`: `attach(_ scene: UIWindowScene)`, `didEnterBackground()`, `willEnterForeground()`, `didBecomeActive()`, `authenticate(reason: String, done: @escaping (Bool) -> Void)`, `static func shouldLock(open: Bool, secure: Bool, leftAt: UInt64?, now: UInt64) -> Bool`
- `LockPlugin`, `jsName = "BubblyLock"`; `kind` por `biometryType`: `.faceID` → `face`, `.touchID` → `touch`, outro → `generic`

- [ ] **Step 1: Teste que falha** (lê arquivos como texto, como `siri-native.test.ts`): os três `.swift` em `PBXFileReference` e `PBXSourcesBuildPhase`; `Info.plist` tem `NSFaceIDUsageDescription` igual a "Para confirmar que é você ao abrir o app e antes de cancelar ou excluir. A Bubbly não recebe seu rosto."; `AppLock.swift` usa `.deviceOwnerAuthentication` e nunca `.deviceOwnerAuthenticationWithBiometrics`; `MainViewController.swift` registra `LockPlugin()`; os quatro métodos do plugin batem com `LockPlugin` do web.
- [ ] **Step 2:** `pnpm vitest run tests/unit/lock-native.test.ts`: FAIL.
- [ ] **Step 3: `AppLock`.** Capa = `UIWindow` própria, `windowLevel = .alert + 1`, imagem `Splash`, fundo `#6D4AFF`, botão "Desbloquear". `attach` roda no fim de `scene(_:willConnectTo:)` e cobre se `open`. Ciclo:
  - `didEnterBackground`: guarda a hora e cobre, para a foto dos apps recentes sair sem a agenda;
  - `willEnterForeground`: dentro dos 5 minutos e sem bloqueio pendente, descobre; senão fica;
  - `didBecomeActive`: bloqueado e ainda não perguntado, pede. A marca "já perguntado" só zera em `didEnterBackground`, porque fechar o Face ID também deixa o app ativo de novo.
  - `canEvaluatePolicy` com erro `.passcodeNotSet`: `LockStore.clear()` e libera. Qualquer outro erro mantém bloqueado.
- [ ] **Step 4: `LockPlugin` e registro**, com as mesmas regras do Android para `setOptions`, `confirm` e pedido já aberto.
- [ ] **Step 5:** teste do Step 1: PASS. Commit `feat(bloqueio): iPhone`, push e PR rascunho com base em `claude/siri-plano`.
- [ ] **Step 6:** rodar `ios-check` nesta branch: `BUILD SUCCEEDED`. Só compila, não envia nada à Apple.

---

### Task 6: Documentação e conferência geral

**Files:** Modify `docs/modulos/apps-loja.md`, `docs/modulos/perfil-ajustes.md`, `docs/modulos/README.md`.

- [ ] **Step 1:** seção "Bloqueio do app" em `apps-loja.md`: plugin, arquivos, regras, Siri e widget. Regra no README: "ação nova de cancelar ou excluir chama `confirmIdentity`".
- [ ] **Step 2:** `pnpm typecheck && pnpm lint && pnpm test`: PASS.
- [ ] **Step 3:** revisão de segurança: nenhum caminho do JavaScript desliga o bloqueio sem confirmar, fora `reset`, que só roda depois de sair da conta.
- [ ] **Step 4:** `graphify update .`, commit `docs(bloqueio): ficha`, push, CI verde.

---

### Task 7: Build único e teste no celular (só com OK do Fernando)

- [ ] **Step 1: Merge** do PR 557 e depois deste. O app já instalado não muda, porque não tem o plugin.
- [ ] **Step 2: Um build de cada**, da main com os dois PRs: `ios-testflight`, no lugar do build da Task 6 da Siri, e `android-release`.
- [ ] **Step 3: Roteiro no iPhone e num Android:**
  1. Ligar os dois interruptores: cada um pede confirmação.
  2. Fechar e tocar no ícone: abertura, Face ID, agenda. A agenda não pisca antes.
  3. Cancelar o Face ID: fica na capa e não pede sozinho. "Desbloquear" pede de novo. Rosto errado: aceita a senha do celular.
  4. WhatsApp e voltar em 1 minuto: não pede. Voltar depois de 5 minutos: pede.
  5. Cancelar horário e excluir cliente: pede; desistir não muda nada. Remarcar não pede.
  6. Tirar a senha do celular e abrir: entra, e o cartão mostra que precisa de senha.
  7. "Novo agendamento no Bubbly" e toque num aviso com o app bloqueado: pede, depois abre a tela certa.
  8. Sair da conta e entrar com o Google: a volta do navegador não trava, e o bloqueio está desligado.
  9. Modo avião com o bloqueio ligado: pede e depois mostra a tela de sem internet.
- [ ] **Step 4:** envio às lojas com OK. Depois de publicada no Android, subir `MIN_ANDROID_BUILD`.
