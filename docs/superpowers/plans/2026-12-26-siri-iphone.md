# Bubbly na Siri Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** oito comandos de voz prontos na Siri assim que o app do iPhone é instalado e a pessoa entra na conta.

**Architecture:** comandos nativos (App Intents) no alvo `App` chamam `GET /api/v1/siri/<comando>` com uma chave só de leitura guardada no Keychain, e falam a frase que o servidor devolve. A chave é emitida e trocada sozinha pelo app web, com o mesmo mecanismo do widget Android (`syncWidget`). O escopo novo `siri` em `api_tokens` a separa das chaves do widget e dos Atalhos antigos.

**Tech Stack:** Next.js 16, Drizzle/Postgres, Vitest, Capacitor 8.6.3, Swift 5 + App Intents, Codemagic.

**Spec:** `docs/superpowers/specs/2026-12-26-siri-iphone-design.md`

## Global Constraints

- iOS 16.0 ou mais novo para a Siri; o app continua instalando no 15.0 (`IPHONEOS_DEPLOYMENT_TARGET` não muda, tudo de App Intents leva `@available(iOS 16.0, *)`).
- Toda frase de comando contém `\(.applicationName)`; no máximo 10 `AppShortcut`.
- Só o primeiro nome do cliente (`firstName`). Chave e nome nunca vão para log.
- Textos em pt-BR, gênero neutro. Sem dependência nova.
- **O envio do app 1.0 (build 3) à Apple está em andamento, com pedido de informação aberto.** Nada neste plano reenvia, cancela ou troca esse envio. Build no TestFlight, merge e envio à loja só com OK direto do Fernando.
- Migration em produção aplica no deploy: o OK de merge precisa citar a migration.
- Trabalhar no worktree `Projetos\ayumi-siri`. Testes de banco só em Postgres local `_test`.
- Execução e revisão em Sonnet.

## Review Focus

1. **Chave revogada no servidor, app ainda "ligado":** o aparelho apaga a chave ao receber 401 e a próxima abertura do app emite outra; não pode ficar travado (Task 4, item 4 do roteiro da Task 6).
2. **App apagado e reinstalado:** o Keychain sobrevive à desinstalação; sem a marca em `UserDefaults`, a chave antiga é apagada e a Siri não fala nada até o login (Task 4, roteiro item 5).
3. **Sem internet ou servidor fora:** a Siri diz que não conseguiu, nunca "agenda livre" (Task 4, roteiro item 6).
4. **Bloqueio que começa ontem ou termina amanhã:** cortado no dia pedido ao calcular os livres (teste na Task 2).
5. **Folha "Novo agendamento" reabrindo ao recarregar ou voltar:** o `?novo=1` sai do endereço ao abrir (teste na Task 3).

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/db/migrations/0NNN_siri_token_scope.sql`, `src/db/schema.ts` | escopo `siri` |
| `src/features/atalhos/device-key.ts` (novo) | emitir, desligar e resolver chave de aparelho (widget e Siri) |
| `src/features/widget/server.ts` | passa a usar `device-key.ts` |
| `src/features/atalhos/core.ts` | frases novas `falaLivres`, `falaPendentes`; `falaResumo` sem valores |
| `src/features/siri/server.ts`, `src/features/siri/actions.ts`, `src/app/api/v1/siri/[comando]/route.ts` (novos) | rota e ligação |
| `src/features/native/siri.ts`, `SiriLink.tsx`, `device-link.ts` (novos), `links.ts`, `NativeBridge.tsx`, `QuickBook.tsx` | lado web do app |
| `mobile/ios/App/App/Siri/*.swift` (novos), `SceneDelegate.swift`, `Info.plist`, `project.pbxproj` | lado nativo |
| `codemagic.yaml` | workflow que só compila |

---

### Task 1: Chave de aparelho com escopo `siri`

**Files:**
- Create: `src/db/migrations/0NNN_siri_token_scope.sql`, `src/features/atalhos/device-key.ts`, `tests/db/siri.test.ts`
- Modify: `src/db/schema.ts:821`, `src/features/widget/server.ts`

**Interfaces:**
- Produces, em `device-key.ts`:
  - `type DeviceScope = "widget" | "siri"`
  - `type Me = { tenantId: string; userId: string }`
  - `MAX_DEVICE_TOKENS = 3` (por usuário e por escopo)
  - `issueDeviceToken(me: Me, scope: DeviceScope): Promise<string>`
  - `revokeDeviceToken(me: Me, scope: DeviceScope, token: string): Promise<void>`
  - `resolveDevice(token: string, scope: DeviceScope): Promise<DeviceAccess | "limite" | null>` (`"limite"` = chave válida que passou do limite por chave)
  - `type DeviceAccess = { tokenId: string; tenantId: string; actor: Actor; professionalId: string | undefined }`
- `issueWidgetToken(me)` e `revokeWidgetToken(me, token)` continuam exportadas de `widget/server.ts`, delegando.

O número da migration sai na hora: maior entre `origin/main` e os PRs abertos, mais 1 (em 26/12 a main estava em 0168 e o PR 552 usa 0167, então seria 0169).

- [ ] **Step 1: Teste que falha** em `tests/db/siri.test.ts`, com a mesma montagem de `tests/db/widget.test.ts` (Studio A com P1 e P2, Studio B) mais um login `u-recepcao-a` com papel `reception`:

```ts
it("chave da Siri não vale no widget nem o contrário", async () => {
  const s = await key.issueDeviceToken({ tenantId: A, userId: "u-dona-a" }, "siri");
  const w = await key.issueDeviceToken({ tenantId: A, userId: "u-dona-a" }, "widget");
  expect(await key.resolveDevice(s, "widget")).toBeNull();
  expect(await key.resolveDevice(w, "siri")).toBeNull();
});
it("a 4ª chave da Siri desliga só a mais antiga da Siri, nunca a do widget", async () => {
  const me = { tenantId: A, userId: "u-dona-a" };
  const w = await key.issueDeviceToken(me, "widget");
  const s: string[] = [];
  for (let i = 0; i < 4; i++) s.push(await key.issueDeviceToken(me, "siri"));
  expect(await key.resolveDevice(s[0]!, "siri")).toBeNull();
  expect(await key.resolveDevice(s[3]!, "siri")).not.toBeNull();
  expect(await key.resolveDevice(w, "widget")).not.toBeNull();
});
it("profissional resolve para a própria agenda; sem profissional ligada, null", async () => {
  const p = await key.issueDeviceToken({ tenantId: A, userId: "u-prof-a" }, "siri");
  expect(await key.resolveDevice(p, "siri")).toMatchObject({ professionalId: P1 });
  const x = await key.issueDeviceToken({ tenantId: A, userId: "u-prof-sem" }, "siri");
  expect(await key.resolveDevice(x, "siri")).toBeNull();
});
```

- [ ] **Step 2:** `pnpm vitest run tests/db/siri.test.ts`. Esperado: FAIL, módulo `device-key` não existe.
- [ ] **Step 3: Migration e schema.**

```sql
-- Chave da Siri no app do iPhone: só leitura, separada do widget e dos Atalhos antigos.
ALTER TABLE api_tokens DROP CONSTRAINT api_tokens_scope_check;
ALTER TABLE api_tokens ADD CONSTRAINT api_tokens_scope_check CHECK (scope IN ('read', 'widget', 'siri'));
```

No schema: `.$type<"read" | "widget" | "siri">()`.

- [ ] **Step 4: Mover para `device-key.ts`** o corpo de `issueWidgetToken`, `revokeWidgetToken` e, de `handleWidget`, o trecho que vai de `activeTokenByHash` até definir `professionalId` (inclui `allowToken`), trocando `"widget"` por `scope`. A trava passa a ser `hashtext(userId || ':' || scope)`; `name` é `"Widget"` ou `"Siri"`. `handleWidget` usa `resolveDevice` e mantém a ordem: limite por IP, chave, limite por chave, consulta.
- [ ] **Step 5:** aplicar as migrations no banco local `_test` e rodar `pnpm vitest run tests/db/siri.test.ts tests/db/widget.test.ts tests/db/atalhos.test.ts`. Esperado: PASS, com `widget.test.ts` sem nenhuma alteração.
- [ ] **Step 6: Commit** `feat(siri): chave de aparelho com escopo próprio`.

---

### Task 2: Frases e rota `/api/v1/siri/[comando]`

**Files:**
- Create: `src/features/siri/server.ts`, `src/app/api/v1/siri/[comando]/route.ts`
- Modify: `src/features/atalhos/core.ts`
- Test: `tests/unit/atalhos.test.ts`, `tests/db/siri.test.ts`

**Interfaces:**
- Consumes: `resolveDevice` (Task 1); `freeGaps`, `minuteOf`, `Span` de `appointments/timeline.ts`; `getHours(tx, prof?)`; `listBlocks(tx, range, prof)`; `listProfessionals(tx)`; `canAs`.
- Produces:
  - `falaResumo(dia: Dia, rows: AtalhoRow[], comValores = true): string`
  - `falaPendentes(hoje: AtalhoRow[], amanha: AtalhoRow[], now: Date): string`
  - `livresDoDia(date: string, day: Day, ocupados: { startsAt: Date; endsAt: Date }[], now: Date): Span[]`
  - `falaLivres(dia: Dia, date: string, day: Day, livres: Span[]): string`
  - `handleSiri(req: Request, comando: string): Promise<Response>`, resposta JSON `{ "fala": string }`
- Contrato da rota (GET, `Authorization: Bearer bub_…`): comandos `agenda-hoje`, `agenda-amanha`, `proximo`, `confirmar`, `livres-hoje`, `livres-amanha`, `resumo`. Outro comando: 404. Chave ausente, errada, de outro escopo ou desligada: o mesmo 401. Limite: 429. Falha: 500. Todas com `fala` e `Cache-Control: private, no-store, max-age=0`.

- [ ] **Step 1: Testes unitários que falham.** `at(h)` monta o instante no dia 2026-12-28 em UTC-3; `day` é `{ opens: "09:00", closes: "18:00" }`:

```ts
expect(falaResumo("hoje", rows, false)).not.toContain("R$");

// livres
const D = "2026-12-28";
expect(livresDoDia(D, day, [], at("08:00"))).toEqual([{ start: 540, end: 1080 }]);
expect(livresDoDia(D, day, [], at("14:07"))).toEqual([{ start: 855, end: 1080 }]); // sobe para 14h15
expect(livresDoDia(D, day, [], at("17:50"))).toEqual([]);
// bloqueio que começou ontem e termina hoje às 11h
expect(livresDoDia(D, day, [{ startsAt: new Date("2026-12-27T20:00:00-03:00"), endsAt: at("11:00") }], at("08:00")))
  .toEqual([{ start: 660, end: 1080 }]);
// bloqueio que começa hoje às 16h e termina amanhã
expect(livresDoDia(D, day, [{ startsAt: at("16:00"), endsAt: new Date("2026-12-29T10:00:00-03:00") }], at("08:00")))
  .toEqual([{ start: 540, end: 960 }]);
expect(falaLivres("hoje", D, day, [{ start: 540, end: 660 }, { start: 840, end: 960 }]))
  .toBe("Hoje você tem livre das nove às onze e das duas da tarde às quatro da tarde.");
expect(falaLivres("hoje", D, day, [{ start: 720, end: 780 }]))
  .toBe("Hoje você tem livre do meio-dia à uma da tarde.");
expect(falaLivres("hoje", D, day, [])).toBe("Hoje você não tem mais horário livre.");
expect(falaLivres("amanha", D, day, [])).toBe("Amanhã você não tem horário livre.");
expect(falaLivres("amanha", D, null, [])).toBe("Amanhã você não tem expediente.");

// confirmações: Ana e Bia pendentes hoje, Caio pendente amanhã
expect(falaPendentes([ana, bia], [caio], now))
  .toBe("Hoje, Ana e Bia ainda não confirmaram. Amanhã, Caio ainda não confirmou.");
expect(falaPendentes([], [], now)).toBe("Não falta ninguém confirmar hoje nem amanhã.");
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/atalhos.test.ts`. Esperado: FAIL.
- [ ] **Step 3: Implementar as frases.** `livresDoDia` corta cada ocupado em `dayRange(date)` (fim do dia = minuto 1440), acrescenta `{ start: 0, end: agora arredondado para cima em 15 min }` quando `date` é hoje e chama `freeGaps`. `falaPendentes` ignora atendimento de hoje que já terminou e, acima de 3 nomes, fala só a quantidade. `falaLivres` cita no máximo 4 espaços e termina com "e mais N".
- [ ] **Step 4: Testes de rota que falham** em `tests/db/siri.test.ts`:
  - profissional `u-prof-a` em `agenda-hoje`: contém "Ana", não contém "Bia" nem "Souza";
  - dona do Studio B em `agenda-hoje`: contém "Cleo", não contém "Ana";
  - `resumo`: `u-dona-a` contém "R$"; `u-recepcao-a` não contém;
  - `livres-hoje` com `u-dona-a` (2 profissionais, não atende): `fala` é "Você tem mais de um profissional na equipe. Abra o Bubbly para ver os horários de cada um.";
  - `apagar-tudo`: 404; sem chave, chave do widget e chave `read`: 401 com corpo idêntico.
- [ ] **Step 5: Implementar `handleSiri` e a rota** na mesma ordem de `handleWidget`. Ocupados dos livres: atendimentos de `listDay` até `blockedUntil`, mais `listBlocks`. Valores no resumo: `canAs(actor, professionalId ? "finance.own" : "finance.salon", professionalId)`. Texto do 401: "Abra o Bubbly e entre na sua conta para eu ver sua agenda." Texto do 500: "Não consegui ver sua agenda agora. Tenta de novo em instantes." Log só `errInfo`, evento `siri_failed`.
- [ ] **Step 6:** `pnpm vitest run tests/unit/atalhos.test.ts tests/db/siri.test.ts && pnpm typecheck && pnpm lint`. Esperado: PASS.
- [ ] **Step 7: Commit** `feat(siri): frases e rota dos comandos de voz`.

---

### Task 3: Ligação automática e "Novo agendamento" no lado web

**Files:**
- Create: `src/features/siri/actions.ts`, `src/features/native/siri.ts`, `src/features/native/SiriLink.tsx`, `src/features/native/device-link.ts`
- Modify: `src/features/native/links.ts`, `src/features/native/NativeBridge.tsx`, `src/features/native/widget.ts`, `src/features/appointments/QuickBook.tsx`, `src/app/(app)/layout.tsx:122`, `src/components/nav/SignOutButton.tsx`, `src/features/salon/DeleteAccountSheet.tsx`
- Test: `tests/unit/widget-link.test.ts`, `tests/unit/siri-link.test.tsx`

**Interfaces:**
- Consumes: `issueDeviceToken`, `revokeDeviceToken`; `syncWidget` e o tipo `WidgetPlugin` de `widget-core.ts`, sem alteração.
- Produces:
  - `linkSiri(): Promise<ActionResult<{ token: string }>>`, `unlinkSiri(token: unknown): Promise<ActionResult>`, iguais às do widget
  - `siriPlugin(): WidgetPlugin | null`: só em `ios` e com `isPluginAvailable("BubblySiri")`
  - `unlinkDeviceOnSignOut(): Promise<void>`: desliga widget e Siri em paralelo, 2 s no máximo, nunca lança; substitui `unlinkWidgetOnSignOut` nos dois lugares que a chamam
  - `appPathFromLink(url: string): "/agenda" | "/agenda?novo=1" | null`
- O plugin nativo da Task 4 atende por `BubblySiri` com `status`, `link` e `unlink`.

- [ ] **Step 1: Testes que falham:**

```ts
expect(appPathFromLink("br.app.bubbly://novo")).toBe("/agenda?novo=1");
expect(appPathFromLink("br.app.bubbly://novo?x=1")).toBeNull();
```

  Em `siri-link.test.tsx`: `siriPlugin()` é null no Android, no navegador e no iPhone sem o plugin (app 1.0); `unlinkDeviceOnSignOut` resolve mesmo se um dos dois plugins lançar; `QuickBook` com `?novo=1` abre a folha uma vez e chama `router.replace("/agenda")`, e sem o parâmetro não abre.

- [ ] **Step 2:** `pnpm vitest run tests/unit/widget-link.test.ts tests/unit/siri-link.test.tsx`. Esperado: FAIL.
- [ ] **Step 3: Implementar.** `SiriLink` repete `WidgetLink` com `siriPlugin()` e `linkSiri`, e entra ao lado dele no layout com o mesmo `owner`. No `NativeBridge`, comparar `location.pathname + location.search` com o caminho. No `QuickBook`, tirar só `novo` do endereço e manter `d` se houver.
- [ ] **Step 4:** `pnpm test && pnpm typecheck && pnpm lint`. Esperado: PASS.
- [ ] **Step 5: Commit** `feat(siri): app do iPhone liga a Siri sozinho`.

---

### Task 4: Comandos nativos no app do iPhone

**Files:**
- Create em `mobile/ios/App/App/Siri/`: `SiriStore.swift`, `SiriPlugin.swift`, `SiriClient.swift`, `BubblyIntents.swift`, `BubblyShortcuts.swift`, `MainViewController.swift`
- Modify: `mobile/ios/App/App/SceneDelegate.swift`, `mobile/ios/App/App/Info.plist`, `mobile/ios/App/App.xcodeproj/project.pbxproj`, `codemagic.yaml`
- Test: `tests/unit/siri-native.test.ts`

**Interfaces:**
- Consumes: contrato da rota (Task 2); nome `BubblySiri` e link `br.app.bubbly://novo` (Task 3).
- Produces:
  - `enum SiriStore`: `static func save(token: String, owner: String, baseUrl: String)`, `static func read() -> (token: String, owner: String, baseUrl: String)?`, `static func clear() -> String?` (devolve a chave apagada)
  - `enum SiriClient`: `static func fala(_ comando: String) async -> String`
  - `class SiriPlugin: CAPPlugin, CAPBridgedPlugin`, `jsName = "BubblySiri"`

- [ ] **Step 1: Teste que falha.** `siri-native.test.ts` lê os arquivos como texto, porque aqui não há Mac: cada `.swift` da pasta `Siri` aparece em `project.pbxproj` como `PBXFileReference` e em `PBXSourcesBuildPhase`; `BubblyShortcuts.swift` tem 8 `AppShortcut(` e toda frase contém `\(.applicationName)`; os 7 comandos usados em `BubblyIntents.swift` são os que `handleSiri` aceita; `Info.plist` tem `CFBundleDevelopmentRegion` `pt-BR`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/siri-native.test.ts`. Esperado: FAIL.
- [ ] **Step 3: `SiriStore`.** Keychain, serviço `br.app.bubbly.siri`, `kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly` (lê com a tela bloqueada, não vai para outro aparelho). `save` grava `siri_ligada = true` em `UserDefaults`; `clear` apaga os dois. `read` sem essa marca apaga o Keychain e devolve nil.
- [ ] **Step 4: `SiriPlugin` e registro.** `status` devolve `owner` ou `NSNull`; `link` recusa se `baseUrl` não for `https` ou se o host não for o de `bridge?.config.serverURL`; `unlink` devolve `token`. `MainViewController: CAPBridgeViewController` registra em `capacitorDidLoad()` com `bridge?.registerPluginInstance(SiriPlugin())`, e o `SceneDelegate` passa a criar `MainViewController()`.
- [ ] **Step 5: `SiriClient.fala`.** `URLSession` efêmera, 8 s. Sem chave ou 401: `SiriStore.clear()` e "Abra o Bubbly e entre na sua conta para eu ver sua agenda." 200 e 429: `fala` do corpo. Qualquer outra coisa, inclusive sem rede ou corpo inesperado: "Não consegui ver sua agenda agora. Tenta de novo em instantes."
- [ ] **Step 6: `BubblyIntents`.** Sete intents de consulta devolvem `some IntentResult & ReturnsValue<String> & ProvidesDialog`, com a frase nos dois lugares. `ResumoIntent` tem `authenticationPolicy = .requiresAuthentication`; os outros seis, `.alwaysAllowed`. `NovoAgendamentoIntent` tem `openAppWhenRun = true` e, no `@MainActor`, abre `br.app.bubbly://novo`.
- [ ] **Step 7: `BubblyShortcuts: AppShortcutsProvider`** com as frases da tabela da spec, na mesma ordem, escritas direto em português. Títulos curtos: Agenda de hoje, Agenda de amanhã, Próximo cliente, Falta confirmar, Livres hoje, Livres amanhã, Resumo do dia, Novo agendamento.
- [ ] **Step 8: Projeto.** `developmentRegion = "pt-BR"` e `knownRegions = ("pt-BR", Base)` no `pbxproj`, `CFBundleDevelopmentRegion` `pt-BR` no `Info.plist`, grupo `Siri` com os seis arquivos. `INAlternativeAppNames` com `Bubbly`/`bâbli` e `Bubli`/`bubli`.
- [ ] **Step 9: Workflow `ios-check`** no `codemagic.yaml`: mesma máquina, `npm ci`, `npx cap sync ios`, depois `xcodebuild -project mobile/ios/App/App.xcodeproj -scheme App -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build`. Sem assinatura, sem `publishing`, `max_build_duration: 20`.
- [ ] **Step 10:** `pnpm vitest run tests/unit/siri-native.test.ts`: PASS. Commit `feat(siri): comandos nativos no app do iPhone`, push e PR rascunho.
- [ ] **Step 11:** rodar `ios-check` nesse branch. Esperado: `BUILD SUCCEEDED` e, no log, o passo `ExtractAppIntentsMetadata` sem erro. Só compila, não envia nada à Apple.

---

### Task 5: Documentação e conferência geral

**Files:** Modify `docs/modulos/atalhos.md`, `docs/modulos/widget.md`, `docs/modulos/README.md`

- [ ] **Step 1:** em `atalhos.md`, trocar o aviso de 23/11 e a frase que diz que a fase 2 é planejada pelo estado novo: comandos, rota, escopo `siri`, ciclo da chave e arquivos nativos. Em `widget.md`, apontar `device-key.ts`. Na tabela do README: "mexeu em frase da Siri, não precisa de build; mexeu em comando, precisa".
- [ ] **Step 2:** `pnpm typecheck && pnpm lint && pnpm test`. Esperado: tudo PASS.
- [ ] **Step 3:** revisão de segurança dos arquivos tocados: isolamento por salão, chave em log, os 401 idênticos.
- [ ] **Step 4:** `graphify update .`, commit `docs(siri): ficha dos comandos de voz`, push, CI verde.

---

### Task 6: No ar e teste no iPhone (merge, build e envio só com OK do Fernando)

- [ ] **Step 1: Merge do PR**, com OK que cite a migration. A versão 1.0 do app não muda: sem o plugin, `siriPlugin()` é null.
- [ ] **Step 2: Build no TestFlight** (`ios-testflight`) a partir da main. Se a 1.0 já tiver sido aprovada, subir antes `MARKETING_VERSION` para `1.1` nos dois blocos do `pbxproj`, porque a Apple recusa build novo de versão já publicada. O build não é escolhido na ficha da loja.
- [ ] **Step 3: Roteiro no iPhone, com Siri em português:**
  1. Instalar, entrar na conta e falar os 8 comandos, cada um 3 vezes. Anotar os que a Siri não entende.
  2. Bloquear o celular: "Próximo cliente no Bubbly" responde; "Resumo do dia no Bubbly" pede desbloqueio.
  3. "Novo agendamento no Bubbly" com o app fechado: abre na folha. Voltar e recarregar não reabre.
  4. Desligar a chave no servidor: a Siri pede para abrir o app; abrir e perguntar de novo funciona.
  5. Apagar o app, instalar e perguntar antes de entrar: a Siri não fala a agenda.
  6. Modo avião: a Siri diz que não conseguiu, sem dizer que está livre.
  7. Sair da conta e perguntar: não fala a agenda. Entrar com outra conta: fala só a dela.
- [ ] **Step 4: Decidir pelo resultado.** Se a Siri entender "Bubbly" em pelo menos 2 de 3 tentativas por comando, enviar a versão 1.1 à loja com OK e abrir o plano de "Marcar horário". Se não, ajustar frases e pronúncia e repetir o Step 2.
