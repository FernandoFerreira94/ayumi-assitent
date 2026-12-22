# Primeiro acesso clean, saída do Instagram e tour por página: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**NÃO EXECUTAR antes da aprovação do Fernando.** Execução e revisão em Sonnet.

**Goal:** deixar a entrada só com título e ação, tirar a pessoa do navegador do Instagram sem perder o login e explicar quatro páginas em dois balões.

**Architecture:** a entrada muda em um ponto só (`EntryScreen` ganha a folha "Como funciona?"). A saída do Instagram é uma rota nova, `/abrir`, com código de uso único sobre o plugin `oneTimeToken` que já existe. O tour atual vira um player que recebe os passos, e cada página monta o seu.

**Tech Stack:** Next.js (App Router), React, Tailwind v4, vaul, Better Auth, Drizzle/Postgres, Vitest, Playwright.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-16-primeiro-acesso-instagram-tours-design.md`

## Global Constraints

- Ler `AGENTS.md` e `docs/modulos/README.md` antes. No fim de cada PR: ficha do módulo atualizada e `graphify update .`.
- Nenhuma dependência nova. Interface em pt-BR. Toque mínimo de 44 px. Cor só por token.
- Três PRs da `main`, um worktree cada: `claude/entrada-clean`, `claude/sair-instagram`, `claude/tour-paginas`. O quarto, `claude/tour-pagamentos-equipe`, sai da `claude/empresa` depois que ela receber o PR 3.
- PR sempre rascunho. Merge e migration em produção só com OK do Fernando (merge na `main` publica sozinho).
- Código de sessão: 32 bytes, só o hash no banco, uso único, 3 minutos. Nunca em log.
- "Copiar link" copia sem o código.
- Play Store: `https://play.google.com/store/apps/details?id=br.app.bubbly`.
- Verificação de cada PR: `pnpm typecheck && pnpm lint && pnpm test`. E2e local: `pnpm build`, subir `pnpm exec next start -p 3100` com o env do `playwright.config.ts` e então `pnpm test:e2e <spec>`. Banco sempre o local (`bubbly-local-db`, porta 5451); `.env.local` aponta para produção, então definir `DATABASE_URL` no processo.

## Review Focus

1. Convite de equipe ou plano escolhido no site, aberto pelo Instagram: o destino chega ao Safari ou Chrome (Tarefa 5).
2. Código aberto duas vezes, ou depois de 3 minutos: login normal com aviso, sem erro 500 (Tarefa 4).
3. App da loja no Android (`; wv)` e `BubblyApp/` no user agent): nunca cai em `/abrir` (Tarefa 3).
4. Página com tour aberta por link com folha, busca ou filtro: o tour espera a próxima visita (Tarefa 8).
5. Conta em só consulta ou falha ao gravar "visto": o tour fecha e não reaparece na mesma sessão (Tarefa 7).

---

# PR 1: primeiro acesso

### Tarefa 1: folha "Como funciona?" no `EntryScreen`

**Files:**
- Create: `src/features/onboarding/HowSheet.tsx`
- Modify: `src/features/onboarding/EntryScreen.tsx`
- Test: `tests/e2e/primeiro-acesso.spec.ts`

**Interfaces:**
- Produces: `HowSheet({ title, children }: { title: string; children: ReactNode })`: botão-link "Como funciona?" e a folha (`Drawer`, `useSheetSide`, `sheetClass`, `SHEET_SCROLL`, `SidePanelClose`, igual a `InstallSheet`).
- Produces: `EntryScreen` troca `text` e `tag` por `how?: ReactNode`. Sem `how`, sem link.

- [ ] **Passo 1: teste que falha.** Na tela Você (teste "a agenda manda para o primeiro acesso..."):

```ts
await expect(page.getByText("É assim que o Bubbly fala com você no app.")).toHaveCount(0);
await page.getByRole("button", { name: "Como funciona?" }).click();
await expect(page.getByRole("dialog").getByText("É assim que o Bubbly fala com você no app.")).toBeVisible();
await page.keyboard.press("Escape");
await expect(page.getByRole("heading", { name: "Como você se chama?" })).toBeVisible();
```

- [ ] **Passo 2:** rodar `pnpm test:e2e tests/e2e/primeiro-acesso.spec.ts`. Esperado: falha em `toHaveCount(0)`.
- [ ] **Passo 3:** criar `HowSheet`. O link fica logo abaixo do título, centralizado, `min-h-11 text-sm font-bold text-primary-text`. Título da folha = título da tela.
- [ ] **Passo 4:** em `EntryScreen`, trocar `text`/`tag` por `how` e mostrar `LeaveEntry` só quando `step !== "done" && !canSkip(step)`.
- [ ] **Passo 5:** migrar só `EntryYou`, `EntrySalon` e `EntryHours`: o `text` e o `Fine` de cada um viram parágrafos em `how`, com o mesmo texto de hoje.
- [ ] **Passo 6:** o teste do Passo 1 passa. O `typecheck` ainda acusa as telas de `EntryFlow`; a Tarefa 2 resolve. Commit junto com ela.

### Tarefa 2: telas opcionais só com título

**Files:**
- Modify: `src/features/onboarding/EntryFlow.tsx`, `src/features/install/InstallGuide.tsx`
- Test: `tests/e2e/primeiro-acesso.spec.ts`

**Interfaces:**
- Consumes: `how` da Tarefa 1; `InstallSheet({ install, open, onOpenChange })`, que já existe.

- [ ] **Passo 1: ajustar o teste** "depois de Horários: Mensagens...":

```ts
await expect(page.getByRole("heading", { name: "Suas mensagens já estão prontas" })).toBeVisible();
await expect(page.getByText("Opcional · leva 1 minuto")).toHaveCount(0);
await expect(page.getByText("Assim o cliente recebe o lembrete")).toHaveCount(0);
await page.getByRole("button", { name: "Ver e editar mensagens" }).click();
await expect(page.getByText("Assim o cliente recebe o lembrete")).toBeVisible();
await page.getByRole("button", { name: "Continuar", exact: true }).click();
// Em "O que o Bubbly faz"
await expect(page.getByText("Marque em 3 toques", { exact: false })).toHaveCount(0);
```

  Na tela Instalar, o `heading` esperado passa a ser só "Instale o Bubbly no celular".
- [ ] **Passo 2:** rodar o spec. Esperado: falha no título de Mensagens.
- [ ] **Passo 3: textos.** O `text` atual de cada tela vai para `how`; o `Fine` e o `tag` somem da tela. Títulos que mudam:
  - Mensagens: "Suas mensagens já estão prontas". `how`: "Elas só saem depois que você conectar o WhatsApp, em Ajustes. Você pode mudar o texto ou desligar qualquer uma."
  - Localização: "Quer ver a previsão do tempo da sua cidade?". `how`: texto atual.
- [ ] **Passo 4: Mensagens.** `MessagesCenter` começa fechado. O botão "Ver e editar mensagens" (`aria-expanded`) abre na própria tela, não em folha, porque a central já abre folhas. Botão principal: "Continuar".
- [ ] **Passo 5: O que o Bubbly faz.** Remover `text` dos quatro itens de `INTRO` e do cartão.
- [ ] **Passo 6: Instalar.** Sai a lista de passos. Com `canPrompt`: principal "Instalar agora" e link "Ver como instalar". Sem: principal "Ver como instalar" e link "Continuar". Os dois abrem `InstallSheet`. No miolo, `<Mascot size={120} mood="happy" idle />`. O caso `in-app` fica como está até o PR 2.
- [ ] **Passo 7:** avisos de permissão negada (`Note`) e de Google não conectado continuam na tela. Conferir no código que nenhum foi para `how`.
- [ ] **Passo 8:** rodar a verificação e os specs `primeiro-acesso`, `install` e `equipe`. Esperado: tudo passa.
- [ ] **Passo 9:** prints de cada tela em 390×844 e 1280×800, ficha `docs/modulos` atualizada, commit `feat(entrada): telas só com título e folha "Como funciona?"`, PR rascunho.

---

# PR 2: saída do Instagram

### Tarefa 0: teste no aparelho (antes de qualquer código do PR 2)

- [ ] **Passo 1:** criar uma página estática descartável, fora do repositório, com três links: `intent://app.bubbly.app.br/login#Intent;scheme=https;package=com.android.chrome;end`, `x-safari-https://app.bubbly.app.br/login` e um botão que faz `history.replaceState` para `?c=teste`. Publicar só com OK do Fernando.
- [ ] **Passo 2:** o Fernando abre pelo Instagram no iPhone e, se tiver, num Android, e responde: o link abriu o Chrome? Abriu o Safari? O menu ••• abriu o endereço com `?c=teste`? Qual é o texto exato do item do menu? "Entrar com Google" funciona lá dentro?
- [ ] **Passo 3: decidir pelo resultado.**
  - `x-safari-https` falhou: o botão principal do iPhone vira "Copiar link" e a linha do menu ••• sobe para logo abaixo do título.
  - O menu não leva `?c=`: no iPhone a pessoa entra de novo; avisar o Fernando antes de seguir.
  - `intent://` falhou: o Android fica só com a Play Store e a linha do menu •••.
  - O Google funcionou: pular a Tarefa 6.

### Tarefa 3: regras puras

**Files:**
- Create: `src/features/browser-exit/core.ts`, `src/features/browser-exit/key.ts`
- Modify: `src/features/install/platform.ts`
- Test: `tests/unit/browser-exit.test.ts`

**Interfaces:**
- Produces: `needsBrowserExit(userAgent: string): boolean` em `platform.ts`.
- Produces em `core.ts`: `PLAY_URL: string`, `EXIT_TTL_MS = 180_000`, `safeNext(raw: unknown): string`, `chromeIntent(url: string): string`, `safariUrl(url: string): string`.
- Produces em `key.ts`: `exitKey(code: string): string` (prefixo `browser-exit:` + SHA-256, como `codeKey`).

- [ ] **Passo 1: testes que falham.**

```ts
const IG_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 350.0";
const IG_AND = "Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36 Instagram 350.0";
it("Instagram precisa sair; app da loja e navegador comum não", () => {
  expect(needsBrowserExit(IG_IOS)).toBe(true);
  expect(needsBrowserExit(IG_AND)).toBe(true);
  expect(needsBrowserExit("Mozilla/5.0 (Linux; Android 15; Pixel 9; wv) Chrome/140.0 BubblyApp/1.0")).toBe(false);
  expect(needsBrowserExit("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Safari/604.1")).toBe(false);
});
it("destino só interno", () => {
  expect(safeNext("/convite/abc")).toBe("/convite/abc");
  for (const bad of ["//mal.com", "https://mal.com", "/\\mal.com", "/abrir?c=x", "/entrar", "", null]) expect(safeNext(bad)).toBe("/agenda");
});
it("endereços de cada sistema", () => {
  const u = "https://app.bubbly.app.br/abrir?c=abc";
  expect(chromeIntent(u)).toBe("intent://app.bubbly.app.br/abrir?c=abc#Intent;scheme=https;package=com.android.chrome;end");
  expect(safariUrl(u)).toBe("x-safari-https://app.bubbly.app.br/abrir?c=abc");
});
it("a chave guardada nunca é o código", () => expect(exitKey("segredo")).not.toContain("segredo"));
```

- [ ] **Passo 2:** `pnpm vitest run tests/unit/browser-exit.test.ts`. Esperado: falha de import.
- [ ] **Passo 3:** implementar. `needsBrowserExit = isInAppBrowser(ua) && !isNativeShell(ua)`. `core.ts` vai para o navegador, por isso `exitKey`, que usa `node:crypto`, fica sozinho em `key.ts`.
- [ ] **Passo 4:** testes passam. Commit `feat(sair-instagram): regras de detecção e endereços`.

### Tarefa 4: código de uso único

**Files:**
- Create: `src/features/browser-exit/server.ts`, `src/features/browser-exit/actions.ts`
- Test: `tests/db/browser-exit.test.ts`

**Interfaces:**
- Consumes: `exitKey`, `EXIT_TTL_MS`, `safeNext` (Tarefa 3); `newCode` de `native/handoff-core`; `auth.$context.internalAdapter`, `auth.api.generateOneTimeToken` e `verifyOneTimeToken`, como em `native/handoff.ts`.
- Produces em `server.ts`: `createExit(headers: Headers, next: string): Promise<string | null>` (null sem sessão); `peekExit(code: string): Promise<{ name: string; email: string } | null>` (não consome; e-mail mascarado, `ca***@gmail.com`); `consumeExit(code: string): Promise<{ ott: string; next: string } | null>`.
- Produces em `actions.ts` (`"use server"`): `renewExit(next: string): Promise<ActionResult<{ code: string }>>`; `openExit(fd: FormData): Promise<void>` (campo `c`).

- [ ] **Passo 1: testes que falham** (Postgres local, como os outros de `tests/db`): `peekExit` duas vezes devolve o nome e não gasta; `consumeExit` devolve o destino na primeira vez e `null` na segunda; linha com `expiresAt` no passado dá `null` nos dois; `createExit` sem sessão dá `null`; a tabela de verificação não contém o código puro; `createExit` com destino `https://mal.com` guarda `/agenda`.
- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3:** implementar. Valor guardado: `{ ott, next, name, email }`, validade `EXIT_TTL_MS`.
- [ ] **Passo 4: `openExit`:** `consumeExit`, depois `auth.api.verifyOneTimeToken({ body: { token: ott }, headers })` (o plugin `nextCookies` grava o cookie) e `redirect(next)`. Qualquer falha: `redirect("/login?link=vencido")`. Log só `browser_exit_failed` com `errCode`, sem código nem e-mail. `redirect` fica fora do `try`.
- [ ] **Passo 5:** testes passam. Commit `feat(sair-instagram): código de uso único`.

### Tarefa 5: tela `/abrir` e desvio no `/entrar`

**Files:**
- Create: `src/app/abrir/page.tsx`, `src/app/abrir/loading.tsx`, `src/features/browser-exit/ExitScreen.tsx`
- Modify: `src/app/entrar/route.ts`, `src/proxy.ts`, `src/app/login/LoginForm.tsx`, `src/features/install/InstallGuide.tsx`, `src/features/onboarding/EntryFlow.tsx`, `src/features/onboarding/steps.ts`
- Test: `tests/e2e/sair-instagram.spec.ts`, `tests/unit/onboarding-steps.test.ts`

**Interfaces:**
- Consumes: tudo das Tarefas 3 e 4.
- Produces: `ExitScreen({ platform, code, next }: { platform: InstallPlatform; code: string; next: string })`.

- [ ] **Passo 1: testes que falham** (com `fixtures`; contexto do navegador com o user agent `IG_IOS` ou `IG_AND`):
  - iPhone, `/entrar` → URL `/abrir`, título "Continue no Safari", botão "Abrir no Safari", texto "Não abriu? Toque em ••• e em Abrir no navegador.".
  - Android → título "Baixe o Bubbly", link "Baixar na Play Store" com `href` igual a `PLAY_URL`, link "Abrir no Chrome" com `href` que começa com `intent://`.
  - "Continuar por aqui" → `/agenda`, e recarregar não volta para `/abrir`.
  - Segundo contexto, **sem cookies** e com user agent do Safari, abrindo a URL atual da primeira página: título "Continuar como E2E"; tocar leva a `/agenda` com a sessão. Abrir a mesma URL num terceiro contexto leva a `/login`, com "O link venceu. Entre de novo.".
  - Com o cookie de convite, o segundo contexto termina em `/convite/<token>`.
  - User agent comum em `/entrar` → `/agenda`.
- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3: `/entrar`.** Depois de calcular `to`: se há sessão, `needsBrowserExit(request.headers.get("user-agent") ?? "")` e `to` não começa com `/admin` nem `/login`, `Location` vira `/abrir?para=<to codificado>`. A limpeza do cookie do plano não muda, porque `to` já carrega a escolha. `GET` passa a receber `request: Request`.
- [ ] **Passo 4: `proxy.ts`.** `/abrir` com `c` passa sem login. Sem `c`, segue a regra normal.
- [ ] **Passo 5: `page.tsx`,** nesta ordem:
  1. user agent de app e sessão: cria o código e mostra `ExitScreen`;
  2. `c` válido (`peekExit`): "Continuar como {nome}", e-mail mascarado embaixo e um `<form action={openExit}>`;
  3. `c` inválido: sem sessão, `/login?link=vencido`; com sessão, `/agenda`;
  4. resto: `/entrar`.
  Metadados com `robots: { index: false }` e `referrer: "no-referrer"`.
- [ ] **Passo 6: `ExitScreen`.** Ao montar e a cada 120 s com a tela visível, `renewExit(next)` e `history.replaceState(null, "", "/abrir?c=<código>&para=<next>")`: o menu ••• leva esse endereço. "Copiar link" copia `location.origin + "/login"` e o botão vira "Link copiado". "Continuar por aqui" vai para `next`, nunca para `/entrar`. Visual: moldura do login, mascote 120, sem barra de progresso.
- [ ] **Passo 7: aviso no login.** `?link=vencido` mostra "O link venceu. Entre de novo." pelo mesmo caminho do `?error=` e limpa o endereço.
- [ ] **Passo 8: limpeza.** Remover `"in-app"` de `InstallHow`, de `InstallScreen` e de `useInstallHow` (no app vira `null`, então a tela é pulada), com caso em `onboarding-steps.test.ts`. Em `InstallHeaderButton`, quando `needsBrowserExit`, o ícone é um link para `/abrir?para=/agenda` e o convite diário não aparece. Tirar a frase "Abriu o link pelo Instagram ou WhatsApp?" de `InstallSheet`.
- [ ] **Passo 9:** verificação completa e specs `sair-instagram`, `auth`, `install`, `primeiro-acesso`, `admin`. Esperado: tudo passa.
- [ ] **Passo 10:** revisão de segurança do diff (`/security-review`), prints nos dois sistemas, ficha do módulo, commit, PR rascunho. O PR diz que falta o teste do Fernando pelo Instagram real.

### Tarefa 6: botão do Google dentro do Instagram (só se a Tarefa 0 confirmar o bloqueio)

**Files:** Modify `src/app/login/LoginForm.tsx` · Test `tests/e2e/sair-instagram.spec.ts`

- [ ] **Passo 1: teste que falha:** com `IG_AND`, em `/login`, tocar em "Entrar com Google" navega para um `intent://` de `/login` (interceptar com `page.on("request")` ou conferir o `href`) e não chama `signIn.social`. Com `IG_IOS`, aparece "Toque em ••• e em Abrir no navegador.".
- [ ] **Passo 2:** no início de `google()`, se `needsBrowserExit(navigator.userAgent)`: Android, `location.href = chromeIntent(url)`; iPhone, `safariUrl(url)` e a linha do menu. `url` é o endereço atual completo, para não perder `?plano=` nem `?seg=`.
- [ ] **Passo 3:** teste passa, commit.

---

# PR 3: tour por página

### Tarefa 7: player reaproveitável e "já viu" por página

**Files:**
- Create: `src/db/migrations/0147_page_tours.sql`, `src/features/tour/pages.ts`, `src/features/tour/PageTour.tsx`, `src/features/tour/PageTourGate.tsx`
- Modify: `src/features/tour/Tour.tsx`, `actions.ts`, `steps.ts`, `ReplayTourButton.tsx`, `src/features/billing/actions.ts`, `src/db/schema.ts` (se `memberships` listar as colunas de tour)
- Test: `tests/unit/page-tours.test.ts`, `tests/db/page-tours.test.ts`, `tests/db/billing-actions.test.ts`

**Interfaces:**
- Produces: `type PageTourId = "financeiro" | "clientes" | "pagamentos-equipe" | "recursos"`; `PAGE_TOURS: Record<PageTourId, TourStep[]>`.
- Produces: `TourPlayer({ steps, open, onClose }: { steps: TourStep[]; open: boolean; onClose: () => void })`, extraído de `Tour`. `Tour` mantém o comportamento atual.
- Produces: `PageTourGate({ id, quiet }: { id: PageTourId; quiet?: boolean })` (servidor).
- Produces: `finishPageTour(id: PageTourId): Promise<ActionResult>`, `resetPageTours(): Promise<ActionResult>`.

- [ ] **Passo 1: migration.** Conferir antes se `0147` está livre em todas as branches.

```sql
-- 0147 · Tour por página: quais páginas a pessoa já viu explicadas.
ALTER TABLE memberships ADD COLUMN page_tours_seen text[] NOT NULL DEFAULT '{}';
```

- [ ] **Passo 2: testes que falham.** Unit: cada página tem exatamente 2 passos, todos `advance: "next"`, com `target` e `text` de até 60 caracteres. Db: `finishPageTour("clientes")` duas vezes deixa uma entrada só; id desconhecido devolve `VALIDATION` e não grava; `resetPageTours` esvazia. Em `billing-actions.test.ts`, recomeçar a conta encerrada também zera `page_tours_seen`.
- [ ] **Passo 3: passos e textos exatos** em `pages.ts`:

| Página | `target` | Título | Texto |
|---|---|---|---|
| financeiro | `[data-tour="fin-resumo"]` | Seu mês em um número | Ganhos menos despesas, já calculado. |
| financeiro | `[data-tour="fin-despesa"]` | Gastou? Lance aqui | O saldo se ajusta sozinho. |
| clientes | `[data-tour="cli-trazer"]` | Traga seus clientes | Do celular, do Google ou um por um. |
| clientes | `[data-tour="cli-busca"]` | Ache em segundos | Procure por nome ou telefone. |
| pagamentos-equipe | `[data-tour="pag-resumo"]` | Quanto pagar à equipe | O total em aberto e o que vence na semana. |
| pagamentos-equipe | `[data-tour="pag-proximos"]` | Toque no nome para pagar | Confira o período e registre o pagamento. |
| recursos | `[data-tour="rec-lista"]` | Ligue só o que você usa | Dá para mudar quando quiser. |
| recursos | `[data-tour="rec-comissao"]` | Comissão no automático | O Bubbly calcula quanto cabe a cada um. |

- [ ] **Passo 4:** extrair `TourPlayer` sem mudar o visual. `tests/e2e/tour.spec.ts` continua passando **sem alteração**.
- [ ] **Passo 5: `PageTourGate`** lê `tour_done_at` e `page_tours_seen` de quem está logado e renderiza `PageTour` só quando o tour principal foi visto, a página não foi e `quiet` é falso. `PageTour` guarda um `Set` em memória do módulo com o que foi fechado: protege contra página em cache e contra falha ao gravar.
- [ ] **Passo 6:** "Rever o tour do app" chama `resetPageTours()` e esvazia o `Set` antes de `startTour()`.
- [ ] **Passo 7:** testes passam. Commit `feat(tour): player por página e registro do que já foi visto`.

### Tarefa 8: Financeiro, Clientes e Recursos

**Files:**
- Modify: `src/app/(app)/financeiro/page.tsx`, `src/app/(app)/clientes/page.tsx`, `src/app/(app)/recursos/page.tsx`, `src/features/salon/FeaturesPanel.tsx`
- Modify (testes): `tests/e2e/fixtures.ts`, `salao.ts`, `gaveta-empresa.spec.ts`, `equipe.spec.ts`, `auth.spec.ts`, `admin.spec.ts`, `vagas.spec.ts`
- Test: `tests/e2e/tour-paginas.spec.ts`

**Interfaces:**
- Consumes: `PageTourGate`, `PageTourId` (Tarefa 7).

- [ ] **Passo 1: não quebrar os outros e2e.** Opção nova na fixture, `pageToursDone: [true, { option: true }]`, que insere os quatro ids. Nos outros arquivos, todo insert em `memberships` que preenche `tour_done_at` e abre uma das páginas também preenche `page_tours_seen`.
- [ ] **Passo 2: testes que falham** (`test.use({ pageToursDone: false })`):
  - Para cada página: dialog com o título 1 e "1 de 2", "Próximo", título 2, "Entendi". Depois de gravar (mesma espera de `tour.spec.ts`), recarregar não mostra dialog.
  - "Pular" em Clientes não marca Financeiro.
  - Não abrem tour: `/clientes?q=ana`, `/clientes?f=sumidas`, `/financeiro?abrir=despesa`, `/financeiro?aba=equipe`.
  - Com `tourDone: false`, `/clientes` mostra só o tour principal.
  - O cartão cabe inteiro na tela nos três projetos do Playwright.
  - "Rever o tour do app", terminar, e `/clientes` volta a explicar.
- [ ] **Passo 3: alvos.** `fin-resumo` na `section` Resumo; `fin-despesa` na `div` do `NewExpenseSheet`; `cli-trazer` na grade de Importar e Novo; `cli-busca` numa `div` em volta de `ClientSearch`; `rec-lista` no `ul` Recursos; `rec-comissao` no `li` de `commissionEnabled`.
- [ ] **Passo 4: encaixe.** `<Suspense fallback={null}><PageTourGate .../></Suspense>` no fim de cada página. `quiet` em Clientes: `!!(q || rawFilter || rawPro || open || trazer)`. Em Financeiro: `abrir` presente; na aba Equipe não montar.
- [ ] **Passo 5:** verificação completa e a suíte e2e inteira. Esperado: tudo passa.
- [ ] **Passo 6:** prints em 390×844 e 1280×800, fichas dos módulos, commit, PR rascunho. O PR avisa: rodar a migration 0147 **antes** do merge, com OK do Fernando.

### Tarefa 9: Pagamentos da equipe (PR na `claude/empresa`)

**Files:** Modify `src/app/(app)/pagamentos/page.tsx`, `src/features/payroll/ui/team/TeamPaymentsTab.tsx` · Test `tests/e2e/tour-paginas.spec.ts`

- [ ] **Passo 1:** a `claude/empresa` precisa já ter recebido o PR 3 da `main`. Se não, parar e avisar.
- [ ] **Passo 2: teste que falha:** dona com comissão ligada, `/pagamentos?aba=equipe` mostra "Quanto pagar à equipe" e depois "Toque no nome para pagar"; `/pagamentos` sem aba não mostra tour.
- [ ] **Passo 3:** `pag-resumo` na `section` "Resumo da equipe", `pag-proximos` na `section` `proximos-pagamentos`, e `PageTourGate id="pagamentos-equipe"` no ramo `team` da página.
- [ ] **Passo 4:** verificação, prints, commit, PR rascunho.

---

## Como executar

Recomendado: **subagentes em Sonnet, um por tarefa**, com revisão entre elas, porque a Tarefa 4 mexe em sessão e um erro ali dá acesso à conta de outra pessoa. PR 1 e PR 3 podem andar ao mesmo tempo. O PR 2 muda `EntryFlow` depois do PR 1, então espera o merge dele.
