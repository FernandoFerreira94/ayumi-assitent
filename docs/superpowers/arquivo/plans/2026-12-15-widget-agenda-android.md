# Widget "Próximo horário" (Android) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Widget de tela inicial no Android que mostra o próximo cliente, o horário e quantos faltam hoje, sem abrir o app.

**Architecture:** O servidor ganha uma chave só do widget e uma rota que devolve a agenda de hoje e amanhã já formatada. O app web entrega a chave ao Android por um plugin Capacitor local. O Android guarda a última agenda, busca a cada 30 min (`JobScheduler`) e recalcula a tela sozinho na virada de cada horário (`AlarmManager`), sem rede.

**Tech Stack:** Next.js 16, Drizzle + Postgres, Vitest; Java 21, Android SDK 36 (minSdk 24), Capacitor 8, `RemoteViews`, JUnit 4.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-15-widget-agenda-android-design.md`. Visual: `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prancha-widget-v2.html` (classe `.suave`; escuro = `.w.dark`).

## Global Constraints

- Só leitura. Payload sem sobrenome, telefone, valor, observação ou id.
- Chave: escopo `widget`, nunca aceita em `/api/v1/atalhos/*`; a chave `read` nunca aceita no widget. Nunca logar chave nem nome.
- Isolamento: `withTenant` + `membershipOf` a cada consulta.
- Sem dependência nova de produção. Única de teste: `org.json:json:20250517` (`testImplementation`), porque o `org.json` do Android é só um stub no JUnit.
- App antigo, iPhone e PWA: nada muda (`Capacitor.isPluginAvailable("BubblyWidget")` falso = não faz nada).
- Java no projeto Android, sem Kotlin. Código compatível com API 24: sem `java.time`.
- Textos em pt-BR, exatamente como na Task 4. Nada de contagem tipo "em 12 min".
- Fonte do sistema em negrito no widget (a Quicksand não carrega de forma confiável em `RemoteViews`).
- Widget fora da tela bloqueada.
- Testes de banco só no Postgres local `_test`. O `.env.local` aponta para PRODUÇÃO: sempre definir `DATABASE_URL`.
- Migration em produção, merge e build de loja só com OK do Fernando.

## Review Focus

1. Pessoa sai da conta durante uma busca: a resposta atrasada não pode regravar a agenda apagada (Tasks 2 e 5).
2. Wi-Fi com página de login devolve 200 em HTML: manter a última agenda, não apagar nem quebrar (Task 5).
3. Virada do dia sem internet: "amanhã" vira "hoje"; dois dias depois não pode mostrar agenda velha (Task 4).
4. Dois atendimentos ao mesmo tempo no salão: o que está em andamento não entra na lista "Depois" (Task 4).
5. Troca de conta no mesmo celular, ou profissional desativada: nunca mostrar a agenda da conta anterior (Tasks 1 e 3).

## Arquivos

| Arquivo | Papel |
|---|---|
| `src/db/migrations/0146_widget_token_scope.sql`, `src/db/schema.ts` | Escopo `widget` em `api_tokens` |
| `src/features/widget/core.ts` | Monta o payload (puro) |
| `src/features/widget/server.ts` | Emite, revoga e responde |
| `src/features/widget/actions.ts` | Server actions de ligar e desligar |
| `src/app/api/v1/widget/agenda/route.ts` | Rota GET |
| `src/features/native/widget-core.ts`, `widget.ts`, `WidgetLink.tsx` | Liga o aparelho à conta |
| `mobile/android/app/src/main/java/br/app/bubbly/widget/*.java` | Widget nativo |
| `mobile/android/app/src/main/res/` | Visual |
| `docs/modulos/widget.md` | Ficha nova |

---

### Preparação

- [ ] Na pasta `ayumi-assitent`, criar o worktree a partir da main atual: `git fetch origin main` e `git worktree add ../ayumi-widget -b claude/widget-agenda-android origin/main`.
- [ ] Copiar para o worktree o desenho e este plano (mesmos caminhos). Instalar: `pnpm install` na raiz e `npm ci` em `mobile/`.
- [ ] Conferir se `0146` segue livre em `origin/main` e nas branches abertas; se não, usar o próximo número.
- [ ] Commit `docs: desenho e plano do widget Android`.

---

### Task 1: Chave do widget e payload no servidor

**Files:**
- Create: `src/db/migrations/0146_widget_token_scope.sql`, `src/features/widget/core.ts`, `src/features/widget/server.ts`, `src/app/api/v1/widget/agenda/route.ts`
- Modify: `src/db/schema.ts` (`scope` vira `$type<"read" | "widget">()`), `src/features/atalhos/server.ts`, `src/features/atalhos/core.ts` (exportar `OPEN`)
- Test: `tests/unit/widget.test.ts`, `tests/db/widget.test.ts`

**Interfaces:**
- Consumes: `spokenTime`, `firstName`, `AtalhoRow`, `OPEN` (`atalhos/core`); `newApiToken`, `hashApiToken`, `tokenLast4`, `bearerToken` (`atalhos/token`); `allowIp`, `allowToken` (`atalhos/rate`); `membershipOf`; `listProfessionals`; `dayRange`, `addDays`, `todayStr`.
- Produces:
  - `atalhos/server.ts`: `activeTokenByHash` passa a devolver também `userId`; `loadRows(tenantId, range, professionalId?: string)`; `clientIp` exportada.
  - `widget/core.ts`:

```ts
export type WidgetItem = { i: number; f: number; hora: string; fim: string; cliente: string; servico: string; aberto: boolean };
export type WidgetDay = { de: number; ate: number; itens: WidgetItem[] };
export type WidgetPayload = { v: 1; visto: string; vistoEm: number; dias: [WidgetDay, WidgetDay] };
export function buildWidgetPayload(rows: AtalhoRow[], now: Date): WidgetPayload;
```

  - `widget/server.ts`: `issueWidgetToken(me: { tenantId: string; userId: string }): Promise<string>`; `revokeWidgetToken(me: { tenantId: string; userId: string }, token: string): Promise<void>`; `handleWidget(req: Request): Promise<Response>`; `MAX_WIDGET_TOKENS = 3`.

- [ ] **Step 1: Teste de unidade que falha** (`tests/unit/widget.test.ts`)

```ts
const at = (iso: string) => new Date(`${iso}-03:00`);
const row = (s: string, e: string, over = {}) => ({ startsAt: at(s), endsAt: at(e), status: "confirmed" as const,
  clientName: "Marina Alves", serviceName: "Manicure em gel", priceCents: 9000, ...over });
const now = at("2026-12-15T13:10:00");

it("separa hoje e amanhã e só leva o necessário", () => {
  const p = buildWidgetPayload([row("2026-12-15T14:30:00", "2026-12-15T15:30:00"),
    row("2026-12-16T09:00:00", "2026-12-16T10:00:00", { clientName: "Paula Reis" })], now);
  expect(p).toMatchObject({ v: 1, visto: "13h10", vistoEm: now.getTime() });
  expect(p.dias[0]).toEqual({ de: at("2026-12-15T00:00:00").getTime(), ate: at("2026-12-16T00:00:00").getTime(),
    itens: [{ i: at("2026-12-15T14:30:00").getTime(), f: at("2026-12-15T15:30:00").getTime(),
      hora: "14h30", fim: "15h30", cliente: "Marina", servico: "Manicure em gel", aberto: true }] });
  expect(p.dias[1].itens[0]!.cliente).toBe("Paula");
  expect(JSON.stringify(p)).not.toMatch(/Alves|9000/);
});
it("falta sai da lista; atendido fica como fechado", () => {
  const s = "2026-12-15T09:00:00", e = "2026-12-15T10:00:00";
  const p = buildWidgetPayload([row(s, e, { status: "no_show" }), row(s, e, { status: "done" })], now);
  expect(p.dias[0].itens.map((x) => x.aberto)).toEqual([false]);
});
```

- [ ] **Step 2:** `pnpm vitest run tests/unit/widget.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3:** Implementar `buildWidgetPayload`. `aberto` = status em `OPEN`.
- [ ] **Step 4:** Repetir o comando → PASS.
- [ ] **Step 5: Teste de banco que falha** (`tests/db/widget.test.ts`, mesma montagem de `tests/db/atalhos.test.ts`). Estúdio A: dona sem profissional, login de profissional ligado à P1, um atendimento em P1 (Ana) e outro em P2 (Bia). Estúdio B: uma dona. Um `it` para cada caso:
  - dona sem profissional recebe Ana e Bia; o login de P1 recebe só Ana; dona com `professional_id = P1` ativa recebe só Ana; com P1 inativa recebe as duas.
  - dona de B nunca recebe nomes de A.
  - chave `widget` em `handleAtalho` → 401; chave `read` em `handleWidget` → 401.
  - sem chave, revogada, usuário sem vínculo, login de profissional desativada, `user_id` nulo → 401 com corpo exato `{ "erro": "desligado" }`.
  - 4ª chave do mesmo usuário → a 1ª recebe 401 e as outras três 200; a chave de outro usuário continua em 200.
  - `revokeWidgetToken` chamado por outro usuário não desliga a chave.
  - resposta 200 tem `cache-control` com `no-store`.
- [ ] **Step 6:** Subir o Postgres de teste e aplicar as migrations nele como descrito no `AGENTS.md` (container `bubbly-test-pg`, porta 54331, banco `assist_test`, `DATABASE_URL` definido no processo). `pnpm vitest run tests/db/widget.test.ts` → FAIL.
- [ ] **Step 7:** Migration (o nome da restrição é o padrão do Postgres; confirmar com `\d api_tokens`):

```sql
-- 0146 · Chave do widget do celular: só a agenda da própria pessoa, sem valores. Não abre as rotas da Siri.
ALTER TABLE api_tokens DROP CONSTRAINT api_tokens_scope_check;
ALTER TABLE api_tokens ADD CONSTRAINT api_tokens_scope_check CHECK (scope IN ('read', 'widget'));
```

- [ ] **Step 8:** Implementar `widget/server.ts` e a rota (`await connection(); return handleWidget(req)`).
  - `issueWidgetToken`: em um `withTenant`, trava por usuário com `pg_advisory_xact_lock(hashtext(userId))`, insere (`name: "Widget"`, `scope: "widget"`) e revoga as mais antigas além de `MAX_WIDGET_TOKENS`.
  - `handleWidget`: `allowIp` → `bearerToken` → `activeTokenByHash` → escopo → `allowToken` → `membershipOf(userId)` com o mesmo `tenantId` → profissional ativa? filtra por ela → `loadRows` de hoje e amanhã → `buildWidgetPayload`. `markTokenUsed` não pode derrubar a resposta. 429 `{erro:"limite"}`; 500 `{erro:"falha"}` com `log("error", "widget_failed", errInfo(e))`.
  - `listApiTokens` passa a filtrar `scope = 'read'`.
- [ ] **Step 9:** Aplicar a migration no banco de teste e rodar `pnpm vitest run tests/db/widget.test.ts tests/db/atalhos.test.ts tests/unit/widget.test.ts tests/unit/atalhos.test.ts` → PASS.
- [ ] **Step 10:** Commit `feat(widget): chave e rota da agenda do widget`.

---

### Task 2: Plugin nativo, armazenamento e cópia de segurança

**Files:**
- Create: `mobile/android/app/src/main/java/br/app/bubbly/widget/{WidgetStore,WidgetPlugin}.java`, `mobile/android/app/src/main/res/xml/{backup_rules,data_extraction_rules}.xml`
- Modify: `MainActivity.java`, `AndroidManifest.xml`, `mobile/android/app/build.gradle` (`testImplementation "org.json:json:20250517"`)
- Test: `mobile/android/app/src/test/java/br/app/bubbly/widget/WidgetStoreTest.java`

**Interfaces:**
- Produces:

```java
final class WidgetStore {
  interface Kv { String get(String k); void putAll(Map<String, String> v); void clear(); }
  static WidgetStore of(Context c);            // SharedPreferences "bubbly_widget"
  WidgetStore(Kv kv);
  void link(String token, String owner, String baseUrl); // conta diferente apaga o payload antigo
  String token(); String owner(); String baseUrl(); String payload();
  boolean savePayloadIf(String token, String payload);   // só grava se a chave ainda é a mesma
  boolean clearIf(String token);
  String clear();                              // devolve a chave que havia, ou null
}
```

  - Plugin público `@CapacitorPlugin(name = "BubblyWidget")`: `status()` → `{ owner: string | null }`; `link({ token, owner, baseUrl })`; `unlink()` → `{ token: string | null }`.

- [ ] **Step 1: Testes que falham** com um `Kv` em memória: `savePayloadIf` com chave trocada ou apagada devolve `false` e não grava; `link` com outro `owner` zera `payload()`; `link` com o mesmo `owner` mantém; `clearIf` com chave velha não apaga; `clear` devolve a chave e zera tudo.
- [ ] **Step 2:** Rodar → FAIL (PowerShell, em `ayumi-widget\mobile`):

```powershell
npx cap sync android; cd android
$env:JAVA_HOME="C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot"; $env:ANDROID_HOME="$env:LOCALAPPDATA\Android\Sdk"
.\gradlew.bat testDebugUnitTest
```

- [ ] **Step 3:** Implementar. Os métodos que leem e gravam usam um lock estático (o job e o plugin criam instâncias diferentes). O `Kv` real grava com `commit()`. `WidgetPlugin.link` rejeita token fora de `^bub_[A-Za-z0-9_-]{43}$` e `baseUrl` que não seja `https://…` ou `http://localhost:…`.
- [ ] **Step 4:** Em `MainActivity.onCreate`, `registerPlugin(WidgetPlugin.class)` antes de `super.onCreate(...)`.
- [ ] **Step 5:** No `<application>`, `android:fullBackupContent="@xml/backup_rules"` e `android:dataExtractionRules="@xml/data_extraction_rules"`, excluindo só `sharedpref` `bubbly_widget.xml` (no segundo, em `cloud-backup` e `device-transfer`). A chave não pode ir para outro celular.
- [ ] **Step 6:** `.\gradlew.bat testDebugUnitTest assembleDebug` → BUILD SUCCESSFUL.
- [ ] **Step 7:** Commit `feat(widget): plugin e armazenamento no Android`.

---

### Task 3: Ligar e desligar sozinho pelo app web

**Files:**
- Create: `src/features/widget/actions.ts`, `src/features/native/widget-core.ts`, `src/features/native/widget.ts`, `src/features/native/WidgetLink.tsx`
- Modify: `src/app/(app)/layout.tsx`, `src/components/nav/SignOutButton.tsx`, `src/features/salon/DeleteAccountSheet.tsx`, `src/features/native/{links.ts,NativeBridge.tsx}`, `tests/unit/writable-guard.test.ts`
- Test: `tests/unit/widget-link.test.ts`

**Interfaces:**
- Consumes: `issueWidgetToken`, `revokeWidgetToken` (Task 1); plugin `BubblyWidget` (Task 2).
- Produces:

```ts
// actions.ts ("use server"), com requireTenant
export async function linkWidget(): Promise<ActionResult<{ token: string }>>;
export async function unlinkWidget(token: unknown): Promise<ActionResult>;
// widget-core.ts (puro)
export type WidgetPlugin = {
  status(): Promise<{ owner: string | null }>;
  link(o: { token: string; owner: string; baseUrl: string }): Promise<void>;
  unlink(): Promise<{ token: string | null }>;
};
export async function syncWidget(p: WidgetPlugin, owner: string, baseUrl: string, issue: typeof linkWidget): Promise<void>;
// widget.ts ("use client")
export function widgetPlugin(): WidgetPlugin | null; // null fora do Android nativo ou sem o plugin
export async function unlinkWidgetOnSignOut(): Promise<void>; // no máximo 2 s, nunca lança
// links.ts
export function appPathFromLink(url: string): "/agenda" | null; // só br.app.bubbly://agenda
```

- [ ] **Step 1: Testes que falham:**
  - mesmo `owner` → não chama `issue` nem `link`.
  - sem `owner` → `link({ token, owner, baseUrl })` uma vez.
  - outro `owner` → `unlink` **antes** de `issue`; se `issue` falhar, continua desligado e `link` não é chamado.
  - `issue` que lança não propaga.
  - `appPathFromLink("br.app.bubbly://agenda")` → `/agenda`; `br.app.bubbly://agenda.evil`, `br.app.bubbly://auth?code=x` e `https://x` → `null`.
- [ ] **Step 2:** `pnpm vitest run tests/unit/widget-link.test.ts` → FAIL.
- [ ] **Step 3:** Implementar o núcleo, a ponte (`registerPlugin("BubblyWidget")` de `@capacitor/core`) e as actions (`try/catch` → `fail("UNKNOWN")`; `unlinkWidget` valida com `isApiTokenShape`).
- [ ] **Step 4:** `WidgetLink({ owner }: { owner: string })` roda `syncWidget` uma vez ao montar, com `location.origin`, e não desenha nada. Renderizar no `AuthGate`, ao lado do `MascotSync`, quando `rows[0]` existe, com `owner` = `` `${rows[0].tenant_id}:${session.user.id}` ``.
- [ ] **Step 5:** Saída: `signOutAndReload` chama `unlinkWidgetOnSignOut()` em paralelo com `disablePushOnSignOut()`, antes do `signOut`. Ele limpa o aparelho primeiro e depois revoga no servidor. `DeleteAccountSheet` chama o mesmo logo antes do `signOut`.
- [ ] **Step 6:** No `appUrlOpen` do `NativeBridge`, tratar `appPathFromLink` antes do login: se já está em `/agenda`, não recarrega; senão `location.assign`.
- [ ] **Step 7:** Em `writable-guard.test.ts`, liberar `widget/actions.ts:linkWidget` e `widget/actions.ts:unlinkWidget` com o motivo `"aparelho da pessoa, não dado do estabelecimento"`.
- [ ] **Step 8:** `pnpm typecheck && pnpm lint && pnpm vitest run tests/unit` → PASS.
- [ ] **Step 9:** Commit `feat(widget): liga e desliga com a conta`.

---

### Task 4: Regra do que aparece (Java puro)

**Files:**
- Create: `mobile/android/app/src/main/java/br/app/bubbly/widget/{WidgetAgenda,WidgetView}.java`
- Test: `mobile/android/app/src/test/java/br/app/bubbly/widget/WidgetViewTest.java`

**Interfaces:**
- Consumes: JSON `WidgetPayload` da Task 1.
- Produces:

```java
final class WidgetAgenda { static WidgetAgenda parse(String json) throws JSONException; } // recusa v != 1 ou sem 2 dias
final class WidgetView {
  enum Kind { SIGNED_OUT, EMPTY, FREE, DONE, NEXT, NOW }
  static final class Line { final String hour, client, service; }
  final Kind kind; final String label, hour, client, service, right, title, footer;
  final List<Line> lines;   // até 3
  final long nextChange;    // ms; 0 = nenhum
  static WidgetView of(boolean linked, WidgetAgenda agenda, long now); // agenda pode ser null
}
```

**Regra:** o dia é aquele com `de <= now < ate`. Principal = primeiro item aberto com `f > now`. Se `i <= now`, é `NOW`; senão `NEXT`. Depois = abertos com `i > now`, fora o principal. `nextChange` = o menor instante futuro entre `i` e `f` dos abertos e o `ate` do dia. Campo sem texto é `""`.

| Situação | Textos exatos |
|---|---|
| `NEXT` | label `Próximo`; right `Faltam 4 hoje` (conta o principal) ou `Último de hoje` |
| `NOW` | label `Agora, até 15h30`; right `Depois, faltam 3`, `Depois, falta 1` ou `Último de hoje` |
| busca com mais de 60 min (`NEXT` e `NOW`) | right `Visto às 13h10`; se a busca foi antes de `de`, `Visto ontem` |
| `FREE` (nenhum item no dia) | label `Hoje`; title `Agenda livre`; footer do amanhã |
| `DONE` (há itens, nenhum pendente) | label `Hoje`; title `Tudo atendido`; footer `Foram 7 atendimentos.` ou `Foi 1 atendimento.`, mais o amanhã sem o nome: `Amanhã começa às 9h.` |
| footer do amanhã (`NEXT`, `NOW`, `FREE`) | `Amanhã começa às 9h, com Paula`; sem item: `Amanhã sem cliente marcado`; dia desconhecido: `""` |
| `EMPTY` (sem agenda ou fora dos dois dias) | title `Sem agenda para mostrar`; footer `Abra o Bubbly para atualizar` |
| `SIGNED_OUT` | title `Entre para ver sua agenda`; footer `O widget se liga sozinho depois.` |

O "começa às" usa o primeiro item **aberto** de amanhã. Em `DONE` contam todos os itens do dia.

- [ ] **Step 1: Testes que falham**, com os horários da prancha (14h30 Marina, 16h Júlia, 17h Carla, 18h30 Renata; amanhã 9h Paula), um método por linha da tabela e mais:
  - às 14h30 em ponto vira `NOW`; às 15h30 em ponto vira `NEXT` com Júlia.
  - `nextChange` às 13h10 = 14h30; às 14h45 = 15h30; depois do último = `ate`.
  - dois abertos em andamento: o primeiro é o principal e o outro não entra em `lines` nem na conta.
  - item fechado com `f > now` é pulado.
  - no dia seguinte, sem busca nova: Paula vira `NEXT`, right `Visto ontem` e footer `""`.
  - dois dias depois: `EMPTY`.
  - `parse` lança `JSONException` para `<html>`, `{}` e `{"v":2}`.
- [ ] **Step 2:** `.\gradlew.bat testDebugUnitTest` → FAIL.
- [ ] **Step 3:** Implementar as duas classes, sem nenhuma classe do Android além de `org.json`.
- [ ] **Step 4:** Repetir → PASS.
- [ ] **Step 5:** Commit `feat(widget): regra do que o widget mostra`.

---

### Task 5: Visual, atualização e toque

**Files:**
- Create em `java/br/app/bubbly/widget/`: `AgendaWidget.java` (`AppWidgetProvider`), `WidgetRenderer.java`, `WidgetSyncJob.java` (`JobService`), `WidgetHttp.java`
- Create em `res/`: `layout/widget_{small,medium,large,message}.xml`, `drawable/widget_{bg,panel,divider,button}.xml`, `drawable-night/widget_bg.xml`, `values/widget.xml`, `values-night/widget.xml`, `values-v31/widget.xml`, `drawable-nodpi/widget_bolha{,_feliz}.webp`, `xml/agenda_widget.xml`, `xml-v36/agenda_widget.xml`
- Modify: `AndroidManifest.xml`, `MainActivity.java`, `WidgetPlugin.java`
- Test: `mobile/android/app/src/test/java/br/app/bubbly/widget/WidgetHttpTest.java`

**Interfaces:**
- Consumes: `WidgetStore` (Task 2), `WidgetView` e `WidgetAgenda` (Task 4).
- Produces:

```java
final class WidgetHttp {
  enum Outcome { SAVE, UNLINK, KEEP }
  static Outcome decide(int status, String body);
}
public final class WidgetSyncJob extends JobService {
  static void schedule(Context c);           // periódico, 30 min, rede obrigatória
  public static void refreshNow(Context c);  // uma vez; nada se não houver widget ou chave
  static void cancel(Context c);
}
public final class AgendaWidget extends AppWidgetProvider { static void redraw(Context c); }
```

- [ ] **Step 1: Teste que falha de `decide`:** 200 com payload válido → `SAVE`; 200 com `<html>` → `KEEP`; 401 com `{"erro":"desligado"}` → `UNLINK`; 401 com HTML → `KEEP`; 302, 429, 500 → `KEEP`.
- [ ] **Step 2:** Rodar → FAIL; implementar `decide`; rodar → PASS.
- [ ] **Step 3: Job.** `GET {baseUrl}/api/v1/widget/agenda` com `HttpURLConnection` em uma thread: `setInstanceFollowRedirects(false)`, 10 s para conectar e para ler, corpo até 256 KB, cabeçalho `Authorization: Bearer`. `SAVE` → `savePayloadIf`; `UNLINK` → `clearIf`; sempre `redraw` e `jobFinished(params, false)`. Ids fixos: 4101 (periódico) e 4102 (agora). Manifesto: `android:permission="android.permission.BIND_JOB_SERVICE"`, `exported="false"`. Declarar a permissão `ACCESS_NETWORK_STATE`.
- [ ] **Step 4: Provider.**
  - `onUpdate` → redesenha, `schedule`, `refreshNow` (também cobre o reinício do celular). `onDisabled` → `cancel` e cancela o alarme. `onAppWidgetOptionsChanged` → redesenha.
  - Depois de desenhar, `AlarmManager.set(RTC, nextChange, …)` com a ação interna `br.app.bubbly.widget.TICK`, que só redesenha da memória. Sem alarme exato e sem acordar o aparelho.
  - Tamanho em retrato por `OPTION_APPWIDGET_MIN_WIDTH` e `OPTION_APPWIDGET_MAX_HEIGHT`: largura < 250 dp → small; altura ≥ 250 dp → large; senão medium. `FREE`, `DONE`, `EMPTY` e `SIGNED_OUT` usam `widget_message`, com a Bolha só em `FREE` e `DONE` (feliz no `DONE`) e a partir de 250 dp de largura. O botão `Abrir o Bubbly` aparece só em `SIGNED_OUT`.
  - Toque no widget inteiro: `PendingIntent` `FLAG_IMMUTABLE`, explícito para `MainActivity`, `ACTION_VIEW`, dado `br.app.bubbly://agenda`. Não criar intent-filter.
- [ ] **Step 5: Atualizar ao usar o app.** `WidgetPlugin.link` e `unlink` → `redraw` + `refreshNow`. `MainActivity.onStop` → `refreshNow`, para o que ela marcou no app aparecer logo.
- [ ] **Step 6: Cores e fundo.** Degradê em `layer-list` (base sólida + três `shape` com `gradient type="radial"`), todos com canto `@dimen/widget_radius` (24 dp; em `values-v31`, `@android:dimen/system_app_widget_background_radius`). Raiz com `android:id="@android:id/background"`. O fim do degradê usa a mesma cor com alfa `00` (ex.: `#006D4AFF`), para não acinzentar. Raio inicial `90%p`, a ajustar na comparação com a prancha.

| Cor | Claro (Suave) | Escuro |
|---|---|---|
| base | `#FDFDFF` | `#17122B` |
| mancha roxa, em cima à esquerda (10%, 0%) | `#2E6D4AFF` | `#8C6D4AFF` |
| mancha rosa, à direita (100%, 30%) | `#38FF8FB1` | `#5CE5547F` |
| mancha roxa, embaixo (30%, 100%) | `#246D4AFF` | `#596D4AFF` |
| texto | `#17142B` | `#F6F3FF` |
| texto secundário | `#5A5670` | `#CFC8E6` |
| rótulo | `#5535E6` | `#CFC2FF` |
| painel da lista | `#B3FFFFFF` | `#17FFFFFF` |
| divisor | `#263B22B8` | `#24FFFFFF` |
| botão | `#B8FFFFFF` | `#24FFFFFF` |

- [ ] **Step 7: Layouts.** Medidas da prancha: hora 40 sp (52 no grande), nome 16 sp (18 no grande), serviço e linhas 13 sp (linhas 14 no grande), rótulo 12 sp, title 20 sp; margem 16 dp no pequeno e na mensagem, 10 dp no médio e no grande; painel com canto 14 dp; coluna da hora com 46 dp. `sans-serif` negrito, `maxLines="1"`, `ellipsize="end"` (o footer da mensagem pode ter 2 linhas). No pequeno, a linha de baixo é `right`. No grande, `right` fica no topo, as linhas mostram o serviço e `footer` fecha embaixo. No médio sem linhas, o painel mostra `footer`.
- [ ] **Step 8: Bolha.** Exportar `bolha(120)` e `bolha(120,'happy')` da prancha em webp de 480 px, fundo transparente, com o Playwright do repo. Imagem decorativa: `importantForAccessibility="no"`.
- [ ] **Step 9: `agenda_widget.xml`:** `minWidth` 250 dp, `minHeight` 110 dp, `minResizeWidth` e `minResizeHeight` 110 dp, `targetCellWidth` 4, `targetCellHeight` 2, `resizeMode="horizontal|vertical"`, `updatePeriodMillis="0"`, `widgetCategory="home_screen"`, `initialLayout="@layout/widget_message"` (sem nomes de exemplo), `previewLayout="@layout/widget_medium"` (com os exemplos da prancha), `description` = `Seu próximo cliente e quantos faltam hoje`. Em `xml-v36`, igual, com `widgetCategory="home_screen|not_keyguard"`. Nome na lista de widgets: `Próximo horário`.
- [ ] **Step 10:** `.\gradlew.bat testDebugUnitTest lintDebug assembleDebug` → BUILD SUCCESSFUL, sem erro novo de lint.
- [ ] **Step 11:** Commit `feat(widget): widget Próximo horário no Android`.

---

### Task 6: Prova no emulador

**Files:** Create `mobile/android/app/src/main/res/drawable-nodpi/widget_preview.webp`. Modify os dois `agenda_widget.xml` (`android:previewImage`). Prints em `C:\Users\ferna\Desktop\WebCode\Projetos\bubbly\prints-widget\`, fora do git.

- [ ] **Step 1:** App web contra o banco **local** (`bubbly-local-db`, porta 5451), com a migration aplicada lá e `DATABASE_URL` definido no processo. Emulador `Colinas` com `adb reverse tcp:3000 tcp:3000`.
- [ ] **Step 2:** Gerar um APK com `server.url` em `http://localhost:3000` e `cleartext: true`: mudar só o `capacitor.config.json` copiado em `android/app/src/main/assets/` depois do `cap sync`, sem alterar `mobile/capacitor.config.json`. Instalar com `adb install -r`.
- [ ] **Step 3:** Adicionar o widget e fotografar: pequeno, médio e grande; claro e escuro; `NEXT`, `NOW`, último, livre, tudo atendido e sem login. Comparar lado a lado com a prancha e ajustar o raio das manchas.
- [ ] **Step 4:** Conferir e anotar o resultado de cada um:
  - entrar no app → o widget liga sozinho; tocar → abre `/agenda` com o app fechado e com ele aberto.
  - marcar no app e ir para a tela inicial → aparece em até 1 minuto.
  - modo avião com a hora do emulador 61 min à frente → `Visto às`.
  - sair da conta → `Entre para ver sua agenda`, e no banco a chave fica com `revoked_at`.
  - entrar com outra conta → nenhum dado da anterior.
  - reiniciar o emulador → o widget volta com dados.
  - fonte do sistema em 1,3 → nada cortado na vertical em nenhum tamanho. Se cortar, reduzir a hora com `autoSizeTextType`.
  - nome e serviço longos → reticências.
- [ ] **Step 5:** Se houver emulador com API 24 a 30, abrir uma vez para conferir cantos e tamanhos. Se não houver, registrar como não testado.
- [ ] **Step 6:** Salvar o print do médio como `widget_preview.webp`, recompilar e commitar `feat(widget): prévia na lista de widgets`.

---

### Task 7: Documentação, revisão e PR

**Files:** Create `docs/modulos/widget.md`. Modify `docs/modulos/{README,atalhos,apps-loja}.md`, `codemagic.yaml`.

- [ ] **Step 1:** Ficha do widget (o que faz, arquivos, chave, regra do filtro, atualização, testes) e linha no README. Em `atalhos.md`, o escopo `widget` e o `userId`. Em `apps-loja.md`, o plugin local e a segurança dos dados do Play.
- [ ] **Step 2:** No `codemagic.yaml`, workflow `android-debug`, passo `Testes do widget` com `./gradlew testDebugUnitTest` antes do `Build`.
- [ ] **Step 3:** `pnpm typecheck && pnpm lint && pnpm test` (banco `_test`) e `.\gradlew.bat testDebugUnitTest assembleDebug` → tudo verde. `graphify update .`.
- [ ] **Step 4:** Revisar com `security-audit`: chave, escopo, tenant, log e cópia de segurança.
- [ ] **Step 5:** Push, PR em rascunho com os prints, e parar. Merge, migration 0146 em produção e build no Codemagic esperam o OK do Fernando.

**Ordem para ir ao ar:** merge (a migration roda no start do web) → web publicado → build Android novo. O widget só existe para quem instalar esse build.
