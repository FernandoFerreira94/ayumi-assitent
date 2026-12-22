# Busca de funcionalidades Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Lupa em toda tela + Ctrl+K que abre uma busca local por telas, seções e folhas do app, com botões título/subtítulo que levam direto ao destino.

**Architecture:** Catálogo tipado único (`features/search/catalog.ts`) + função pura de busca (`features/search/match.ts`) testadas em unit; UI cliente montada uma vez no layout do app (`SearchHost`), aberta por evento `bubbly:busca` (mesmo padrão de `openShortcutsHelp`/`openNewAppointment`). Celular = folha vaul; ≥768 px = `<dialog>` central.

**Tech Stack:** Next.js 16 App Router, React 19, Tailwind 4, vaul, Vitest + Testing Library. Sem dependência nova.

**Spec:** `docs/superpowers/arquivo/specs/2026-12-10-busca-funcionalidades-design.md` (prancha: `/mnt/project-files/busca-funcionalidades/prancha-busca.html`).

## Global Constraints
- Nenhuma dependência nova; ícones só de `components/ui/Icon.tsx` (`Icon`, `IconTile`, `IconName`, `Tint`).
- Campo de busca com fonte ≥ 16px (`text-base` ou maior); vaul com `repositionInputs={false}`; diálogo central usa `.notif-dialog`/`.notif-panel`; nada de estilo de teclado no componente.
- Textos pt-BR, neutros ("o cliente"); termos: Estabelecimento, Financeiro, Despesa, serviço.
- Ação nunca vira página: destinos "ação" abrem folha por cima.
- Máx. 6 resultados; vazio = até 2 recentes (localStorage `bubbly:busca:recentes`, só ids) + 3 mais usados (`novo-agendamento`, `nova-despesa`, `vagas`).
- Atalho global Ctrl+K/⌘K abre a busca mesmo com foco num campo; "/" continua como está.
- Toda tela nova funciona em iPhone, tablet e desktop.

## Review Focus
1. Consulta só com espaços/acentos/pontuação ("  ", "çã?") → trata como vazio, sem crash.
2. Consulta longa ou com palavra que não existe junto de uma que existe ("taxa xyzw") → nenhum resultado (todas as palavras precisam bater), mostra estado "não achou".
3. localStorage indisponível ou com lixo (JSON inválido, id que saiu do catálogo) → ignora sem erro.
4. Abrir a busca com outra folha/diálogo já aberto, ou apertar Ctrl+K duas vezes → não abre duas vezes; fechar devolve o foco.
5. Destino com `?abrir=despesa` em tela já aberta (/financeiro) → a folha abre mesmo sem navegação nova, e o parâmetro sai da URL ao fechar.

---

### Task 1: Catálogo + busca pura

**Files:**
- Create: `src/features/search/catalog.ts`, `src/features/search/match.ts`
- Test: `tests/unit/search-match.test.ts`, `tests/unit/search-catalog.test.ts`

**Interfaces:**
- Produces:
  - `type SearchTarget = { href: string } | { action: "novo-agendamento" }`
  - `type SearchItem = { id: string; title: string; subtitle: string; path: string; icon: IconName; tint: Tint; keywords: readonly string[]; target: SearchTarget; ownerOnly?: boolean; flag?: "billing" }`
  - `export const CATALOG: readonly SearchItem[]`; `export const POPULAR_IDS = ["novo-agendamento", "nova-despesa", "vagas"] as const`
  - `normalize(s: string): string` (minúsculas, NFD sem diacríticos, não-alfanumérico vira espaço, espaços colapsados, trim)
  - `type Hit = { item: SearchItem; ranges: { title: [number, number][]; subtitle: [number, number][] } }`
  - `searchCatalog(query: string, opts?: { items?: readonly SearchItem[]; isOwner?: boolean; flags?: { billing?: boolean }; limit?: number; typos?: number }): Hit[]` (padrão: `CATALOG`, isOwner true, flags {}, limit 6, typos 1)
  - `nearMiss(query: string, opts?): Hit | null` = melhor hit com `typos: 2` quando a busca normal não deu nada.

- [ ] **Step 1: Testes da busca** (`search-match.test.ts`, com itens de teste próprios + alguns com CATALOG):
  - `normalize("Cartão  de CRÉDITO!")` → `"cartao de credito"`.
  - `searchCatalog("taxa cartao")[0].item.id === "taxa-cartao"`.
  - `searchCatalog("lembr")` inclui `"lembrete"` como primeiro.
  - `searchCatalog("zap")[0].item.id === "whatsapp"` (sinônimo).
  - `searchCatalog("encaixe")` contém `"vagas"`; `searchCatalog("gasto")[0].item.id === "nova-despesa"`.
  - erro de digitação: `searchCatalog("lembete")` contém `"lembrete"`; palavra de 3 letras não aceita erro.
  - `searchCatalog("taxa xyzw")` → `[]`; `searchCatalog("   ")` → `[]`; `searchCatalog("çã?")` → `[]`.
  - limite: nunca mais que 6.
  - `ownerOnly` some com `isOwner:false`; `flag:"billing"` some sem `flags.billing`.
  - título pesa mais que subtítulo (item A com termo no título vem antes de B com termo só no subtítulo).
  - `ranges.title` de "lembr" em "Lembrete do horário" = `[[0,5]]` (índices no título original; normalizar não muda comprimento para letras latinas acentuadas: mapear por índice depois do NFD-strip).
- [ ] **Step 2:** `pnpm vitest run tests/unit/search-match.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3: Implementar `match.ts`.** Pontuação por palavra da consulta (precisa bater todas; soma): título igual 30 / prefixo 20 / erro 8; keyword igual 24 / prefixo 16 / erro 6; subtítulo igual 10 / prefixo 6 / erro 0 (sem erro no subtítulo). Erro = Levenshtein ≤ `typos` entre a palavra da consulta e a palavra-alvo (ou o prefixo da palavra-alvo de mesmo tamanho), só se a palavra da consulta tem ≥ 4 letras. Empate = ordem do catálogo. Keywords podem ter várias palavras ("maquininha de cartao"): quebrar em palavras.
- [ ] **Step 4: Catálogo** (`catalog.ts`). Cobrir pelo menos estes ids (títulos/subtítulos curtos, ≤ 50 caracteres; caminhos com " › "): telas de `NAV_ITEMS` (`painel`, `pendencias`, `calendario`, `agendamentos`, `vagas` "Vagas e lista de espera", `clientes`, `servicos`, `produtos`, `planos`, `pacotes` → `/planos?aba=pacotes`, `financeiro`, `pagamentos`, `ajustes`, `perfil`); seções de `SECTIONS` (`whatsapp`, `calendarios`, `google` → `/ajustes/calendarios#google`, `iphone-calendario` → `#iphone`, `notificacoes`, `localizacao` → `/ajustes/notificacoes#localizacao`, `mensagens`, `lembrete` "Lembrete do horário" → `/ajustes/mensagens#mensagens`, `ia` → `/ajustes/mensagens#ia`, `expediente`, `agendamento-online`, `mercado-pago` "Receber pelo Mercado Pago" e `sinal` "Sinal no agendamento" → `/pagamentos?aba=configurar`, `plano`, `suporte`); ações `novo-agendamento` (`{action}`), `nova-despesa` → `/financeiro?abrir=despesa`; `taxa-cartao` "Taxa da maquininha de cartão" → procurar onde a taxa (migration `0116_card_fee`, `features/wallet/rules.ts` e quem a edita) é configurada e apontar a rota dela; `atalhos-teclado` não (desktop tem "?"). Sinônimos mínimos: whatsapp ["zap","wpp","whats","numero","conectar"], taxa-cartao ["maquininha","credito","debito","porcentagem","desconto da maquina"], vagas ["encaixe","espera","horario livre"], nova-despesa ["gasto","conta","pagar","saida"], lembrete ["aviso","confirmacao","mensagem automatica"], expediente ["horario de funcionamento","folga","abre","fecha"], mercado-pago ["pix","link de pagamento","receber"], sinal ["adiantamento","entrada","reserva"], clientes ["cliente","contato","cadastro"], financeiro ["dinheiro","caixa","lucro","relatorio"], plano ["assinatura","mensalidade","bubbly"], suporte ["ajuda","duvida","problema"]. Ícone/tint coerentes com `SECTIONS`/`NAV_ITEMS`.
- [ ] **Step 5: Teste do catálogo** (`search-catalog.test.ts`): ids únicos; todo item com `title`, `subtitle`, `path` não vazios; todo `href` (sem `?`/`#`) corresponde a um `page.tsx` existente em `src/app/(app)` (usar `fs.existsSync`); `POPULAR_IDS` existem no catálogo.
- [ ] **Step 6:** `pnpm vitest run tests/unit/search-*.test.ts` → PASS. Commit `feat(busca): catálogo de funcionalidades e busca local`.

### Task 2: SearchHost (folha/diálogo) + abrir de qualquer lugar

**Files:**
- Create: `src/features/search/SearchHost.tsx`, `src/features/search/recent.ts`, `src/features/search/open.ts`
- Modify: `src/app/(app)/layout.tsx` (montar `<SearchHost />` dentro de `Suspense`), `src/components/nav/Shortcuts.tsx` (Ctrl/⌘+K)
- Test: `tests/unit/search-host.test.tsx`, `tests/unit/search-recent.test.ts`

**Interfaces:**
- Consumes: `searchCatalog`, `nearMiss`, `CATALOG`, `POPULAR_IDS`, `SearchItem` (Task 1).
- Produces: `openSearch(): void` (dispara `bubbly:busca`) em `open.ts` (sem "use client" pesado, só dispatch); `readRecent(): string[]`, `pushRecent(id: string): void` em `recent.ts` (máx. 2, mais novo primeiro, sem repetir, try/catch em tudo).

- [ ] **Step 1: Testes** `search-recent.test.ts`: push 3 ids → `readRecent()` tem os 2 últimos, mais novo primeiro; JSON inválido no storage → `[]`; repetir id não duplica.
- [ ] **Step 2: Testes** `search-host.test.tsx` (mock `next/navigation` com `push` espiado e `useIsWide` → true para testar o `<dialog>`; jsdom não tem `showModal`: stub em `HTMLDialogElement.prototype`):
  - após `openSearch()`, campo "O que você procura?" aparece; digitar "zap" mostra botão com "WhatsApp" e o caminho "Ajustes › WhatsApp".
  - Enter abre o primeiro: `push("/ajustes/whatsapp")`.
  - ↓ + Enter abre o segundo.
  - vazio mostra "Mais usados" com "Novo agendamento".
  - "nota fiscal" mostra "Ainda não tem" e link "Pedir ao suporte" com `href` `/ajustes/suporte?texto=nota%20fiscal`.
  - item `novo-agendamento` chama `openNewAppointment` (mock de `@/features/appointments/QuickBook`) e não chama `push`.
- [ ] **Step 3:** rodar → FAIL.
- [ ] **Step 4: Implementar `SearchHost`.** Estado `open`, `q`, `active`. Escuta `bubbly:busca` (ignora se já aberto). `useIsWide()` (de `@/lib/use-media`) escolhe: `<dialog className="notif-dialog">` com `.notif-panel` de `w-[min(92vw,640px)]` posicionado no topo (≈ 12vh), ou `Drawer.Root` vaul (`repositionInputs={false}`, conteúdo `fixed inset-x-0 bottom-0 top-[max(env(safe-area-inset-top),12px)] rounded-t-[28px]`, alça, campo + "Fechar", lista rola em filho com `SHEET_SCROLL`). Campo `type="search"`, `enterKeyHint="go"`, `autoFocus`, `aria-controls` da lista, lista `role="listbox"`, itens `role="option"` com `aria-selected`. Linha = `IconTile` (`size="lg"` não; usar padrão `md` aumentado para 40px via classe se precisar) + título (destaque com `<mark>` usando `ranges`) + subtítulo + caminho (`text-[13px] font-bold text-primary-text`) + chevron. Ao escolher: `pushRecent(id)`, fecha, depois navega (`router.push(href)`) ou chama `openNewAppointment()`. Vazio: chips de recentes (só ids que ainda existem no catálogo) + 3 populares. Sem resultado: `Mascot` (o mesmo usado nos estados vazios do app; ver `components/brand/Mascot.tsx`), título "Ainda não tem "<q>"", texto "Conte pra gente o que você precisa. A equipe recebe o pedido.", `Link` "Pedir ao suporte" (botão primário) e, se `nearMiss` achar, "Talvez seja isto" com 1 linha. Esc fecha (vaul/dialog já fazem). Respeitar "reduzir movimento" (vaul já).
- [ ] **Step 5: Ctrl/⌘+K** em `Shortcuts.tsx`: antes de `shortcutFor`, `if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openSearch(); return; }` (vale mesmo digitando). Adicionar a linha "Buscar no Bubbly" com teclas ["Ctrl", "K"] em `ShortcutsDialog` ROWS.
- [ ] **Step 6:** testes → PASS; `pnpm typecheck` ok. Commit `feat(busca): folha e diálogo de busca com Ctrl+K`.

### Task 3: Lupa no topo, campo no menu lateral, destinos que abrem folha

**Files:**
- Create: `src/components/nav/SearchButton.tsx`
- Modify: `src/components/ui/PageShell.tsx` (lupa antes do sino), `src/components/nav/SideNav.tsx` (campo "Buscar no Bubbly" + `<kbd>Ctrl K</kbd>` entre `SideNavBrand` e o botão Novo agendamento; no trilho 768-1279 vira só o ícone com `title="Buscar (Ctrl K)"`), `src/features/finance/NewExpenseSheet.tsx` (abrir com `?abrir=despesa`), `src/app/(app)/ajustes/suporte/page.tsx` + `src/features/support/ui/SupportThread.tsx` (`?texto=` preenche o campo)
- Test: `tests/unit/search-button.test.tsx`, ajustar testes existentes que contam botões do header/side nav se quebrarem

**Interfaces:**
- Consumes: `openSearch()` (Task 2).
- Produces: `SearchButton` (client; botão redondo de vidro igual ao do sino, `aria-label="Buscar no Bubbly"`, ícone `search`).

- [ ] **Step 1: Teste** `search-button.test.tsx`: clicar no botão "Buscar no Bubbly" dispara o evento `bubbly:busca` (listener espião em `window`).
- [ ] **Step 2:** FAIL → implementar `SearchButton` copiando a casca visual do `NotificationBell` (mesmo tamanho/vidro) → PASS.
- [ ] **Step 3:** `PageShell`: `<SearchButton />` antes do `div[data-tour="bell"]` (celular e desktop). `SideNav`: campo-botão (é um `<button>` com aparência de campo, abre `openSearch()`), visual da prancha (fundo branco, borda `line`, raio 14px, altura 42px, texto muted 15px, `kbd` à direita).
- [ ] **Step 4:** `NewExpenseSheet`: se `useSearchParams().get("abrir") === "despesa"` ao montar ou quando mudar, `setOpen(true)` e trocar a URL sem o parâmetro com `router.replace(pathname, { scroll: false })` ao fechar. Só a instância "despesa variável" padrão (não a de despesa fixa) reage. Se `NewExpenseSheet` aparece em mais de um lugar na mesma tela, só o da tela Financeiro reage (prop `openFromUrl?: boolean`, passada em `financeiro/page.tsx`).
- [ ] **Step 5:** Suporte: `page.tsx` lê `searchParams.texto` (string, até 200 caracteres) e passa `initialText` = `Procurei por "<texto>" no app e não achei. ` para `SupportThread` (nova prop opcional `initialText?: string`, valor inicial do campo). Teste unitário simples em `search-host` ou existente de SupportThread, se houver.
- [ ] **Step 6:** `pnpm typecheck && pnpm lint && pnpm vitest run` → tudo verde (rodar só os que falharem ao corrigir). Commit `feat(busca): lupa no topo, campo no menu lateral e destinos com folha`.

### Task 4: Docs + verificação final
- [ ] Ficha nova `docs/modulos/busca.md` (finalidade, arquivos, como adicionar destino ao catálogo, testes) e linha em `docs/modulos/README.md`; nota em `docs/modulos/marca-ui.md` (lupa no header). Regra em AGENTS.md "Caminho de task / Depois": "tela, seção ou folha nova → acrescente ao catálogo da busca (`features/search/catalog.ts`)".
- [ ] `pnpm typecheck && pnpm lint && pnpm test` (unit). Screenshots (Playwright, se o app subir) ou descrição. Commit `docs(busca): ficha do módulo e regra do catálogo`.
