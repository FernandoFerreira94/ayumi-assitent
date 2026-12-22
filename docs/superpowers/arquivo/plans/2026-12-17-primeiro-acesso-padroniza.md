# Primeiro acesso: padronização clean — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Atalhos de dados embaixo do texto (quebrando linha), textarea de 8 linhas, botão Voltar em Horários e ícones nos grupos de mensagens e nas telas do primeiro acesso.

**Architecture:** Só UI. O `InsertBar wrap` que hoje é do desktop passa a valer em qualquer tamanho, sempre visível; some a barra presa acima do teclado. `EntryScreen` ganha um `icon` opcional. Sem banco, sem migration.

**Tech Stack:** Next.js, React, Tailwind, Vitest (`tests/unit`), Playwright (`tests/e2e`).

**Spec:** `docs/superpowers/arquivo/specs/2026-12-17-primeiro-acesso-padroniza-design.md`

## Global Constraints

- Texto da interface em português do Brasil, sem travessão.
- Alvos de toque com `min-h-11`; texto de campo com 16 px (`text-base`).
- Cor só por token do tema; sem `dark:`.
- Commits separados por tarefa; PR em rascunho, base `main`, branch `claude/entrada-padroniza`.
- Ao fim: `graphify update .` e ficha do módulo em `docs/modulos/` se a regra mudar.

## Review Focus

- Texto longo (500+ caracteres) com os atalhos embaixo: a folha rola e o botão Salvar continua alcançável.
- Atalho tocado com o cursor no meio do texto insere ali e mantém o foco (já coberto hoje; não pode regredir).
- Primeiro acesso em tela de 320 px: os nove atalhos quebram linha sem cortar nem rolar para o lado.
- "Respostas do cliente" (4 atalhos) e "Sinal pendente" (com Sinal) mostram o conjunto certo de atalhos.
- Voltar em Horários não perde o que a pessoa já marcou nos dias (volta e avança com o mesmo rascunho de `EntryHours`).

---

### Task 1: Atalhos embaixo do texto, 8 linhas, em qualquer tela

**Files:**
- Modify: `src/features/reminders/TemplateField.tsx`, `src/features/reminders/MessageEditor.tsx`, `src/features/reminders/RepliesEditor.tsx`
- Test: `tests/unit/template-field.test.tsx`, `tests/e2e/mensagens.spec.ts`

**Interfaces:**
- Produces: `TemplateField` sem a prop `tall` (sempre 8 linhas, `min-h-52`); `InsertBar` sem a prop `wrap` (sempre `flex flex-wrap gap-1.5`); `useTemplateField` sem `writing`, `startInsert` e os handlers `onFocus`/`onBlur`.

- [ ] **Step 1: Ajustar os testes primeiro.** Em `template-field.test.tsx`: o `Harness` renderiza `<InsertBar field={field} />` sempre; trocar o teste "a barra só aparece com o texto em foco" por `"a barra de atalhos aparece embaixo do texto, sem precisar de foco"` (`expect(bar()).not.toBeNull()` logo após o render); apagar "Inserir dado põe o cursor no fim" e o botão "Inserir dado" do `Harness`; manter "tocar em Nome insere no cursor e mantém o foco" e "Salvar não tira o foco".
- [ ] **Step 2: Rodar e ver falhar.** `npx vitest run tests/unit/template-field.test.tsx` — falha no teste novo (a barra ainda depende de `writing`).
- [ ] **Step 3: Implementar em `TemplateField.tsx`.** Remover `tall`, `wrap`, `writing`, `startInsert`, `onFocus`/`onBlur`; `rows={8}`, `min-h-52`; `InsertBar` sempre com `flex flex-wrap gap-1.5` (sem `data-vaul-no-drag` desnecessário: manter só se a folha arrastável ainda precisar). `keepFocus` continua exportado (usado pelo botão Salvar).
- [ ] **Step 4: Implementar em `MessageEditor.tsx` e `RepliesEditor.tsx`.** Remover o botão "Inserir dado", o estado `showVars` e a barra condicionada a `field.writing`; renderizar `<InsertBar field={field} />` logo abaixo do `TemplateField`. "Voltar ao texto original" e "Ver como chega" ficam na linha de links, sem o "Inserir dado".
- [ ] **Step 5: Atualizar e2e.** `mensagens.spec.ts`, teste "tocar em um dado…": o botão "Inserir nome do cliente" já está visível sem tocar no texto; manter as asserções de valor, foco e Salvar fechando no primeiro toque. Acrescentar `await expect(sheet.getByRole("toolbar", { name: "Inserir dado" })).toBeVisible()` antes de tocar.
- [ ] **Step 6: Verificar.** `npx vitest run tests/unit/template-field.test.tsx` passa; `npx tsc --noEmit` e `npx eslint src/features/reminders` sem erro; `npx playwright test tests/e2e/mensagens.spec.ts --project=<celular>` passa (usar o nome de projeto de `playwright.config.ts`).
- [ ] **Step 7: Commit.** `git add -- src/features/reminders tests && git commit -m "Mensagens: atalhos embaixo do texto e caixa de 8 linhas"`

### Task 2: Voltar em Horários

**Files:**
- Modify: `src/features/onboarding/EntryHours.tsx`, `src/features/onboarding/EntryFlow.tsx`
- Test: `tests/e2e/primeiro-acesso.spec.ts`

**Interfaces:**
- Produces: `EntryHours({ initial, onSaved, onBack }: { initial: Day[]; onSaved: (week: Day[]) => void; onBack?: () => void })`, repassando `onBack` ao `EntryScreen`.

- [ ] **Step 1: Teste e2e.** Em `primeiro-acesso.spec.ts`, caso novo `"Horários tem Voltar e volta para a tela anterior"`: chegar em Horários pelo fluxo existente, `getByRole("button", { name: "Voltar" }).click()`, esperar o título da tela anterior (no fluxo atual, "Quer trazer seus clientes?" ou "Escolha seu assistente", conforme `prevStep`).
- [ ] **Step 2: Rodar e ver falhar.** `npx playwright test tests/e2e/primeiro-acesso.spec.ts -g "Horários tem Voltar"` falha (não há botão Voltar).
- [ ] **Step 3: Implementar.** `EntryHours` recebe `onBack` e passa `onBack={onBack}` ao `EntryScreen`; em `EntryFlow.tsx` a chamada vira `<EntryHours initial={initialWeek} onBack={back("hours")} onSaved={…} />`.
- [ ] **Step 4: Verificar.** O teste passa; `npx tsc --noEmit` limpo.
- [ ] **Step 5: Commit.** `git commit -m "Primeiro acesso: botão Voltar em Horários"` (só os arquivos da tarefa, por caminho).

### Task 3: Ícones nos grupos e nas telas

**Files:**
- Modify: `src/features/reminders/MessagesCenter.tsx` (cabeçalho do grupo), `src/features/onboarding/EntryScreen.tsx`, `src/features/onboarding/EntryYou.tsx`, `EntrySalon.tsx`, `EntryHours.tsx`, e a tela de contatos em `EntryFlow.tsx`
- Test: `tests/e2e/primeiro-acesso.spec.ts`, `tests/e2e/mensagens.spec.ts`

**Interfaces:**
- Produces: `EntryScreen` aceita `icon?: { name: IconName; tint: Tint }`; quando presente, renderiza `<IconTile name tint size="lg" />` centralizado acima do título, `aria-hidden`.

- [ ] **Step 1: Teste.** Em `mensagens.spec.ts`: cada seção `getByRole("region", { name: "Ao agendar" })` (e "Lembretes", "Mudanças no horário") contém um ícone do grupo (`[data-icon]` ou o seletor que `IconTile` já expõe; conferir em `components/ui/Icon.tsx`). Em `primeiro-acesso.spec.ts`: as telas Você, Seu salão, Horários e Contatos mostram um `IconTile` acima do título.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.** No cabeçalho do grupo em `MessagesCenter`, `<IconTile name={g.icon} tint={g.tint} />` à esquerda do título e da dica (vale em Ajustes e no primeiro acesso, pois a lista é a mesma). `EntryScreen` ganha o `icon` opcional; passar: Você `users`... usar o nome que existir em `IconName` para pessoa (conferir; se não houver, `sparkles`), Seu salão `scissors`/`calendar`, Horários `clock` (lavender), Contatos `users` (orange). Telas que já têm arte (mascote, `PushArt`, `CalendarArt`, `WeatherArt`) não mudam.
- [ ] **Step 4: Verificar.** Testes passam; prints em celular e computador (320 e 390 px) para o PR.
- [ ] **Step 5: Commit.** `git commit -m "Primeiro acesso: ícones nos grupos de mensagens e nas telas"`

### Task 4: Conferência, docs e PR

- [ ] **Step 1:** `npx tsc --noEmit`, `npx eslint src tests`, `npx vitest run` e os e2e `mensagens`, `primeiro-acesso` (um teste por vez no celular, como nos PRs anteriores) passam.
- [ ] **Step 2:** Atualizar a ficha em `docs/modulos/` do módulo de mensagens (atalhos embaixo do texto) e rodar `graphify update .`.
- [ ] **Step 3:** Push da branch e PR em rascunho com prints (celular 320 e 390, computador). Não juntar sem OK do Fernando.
