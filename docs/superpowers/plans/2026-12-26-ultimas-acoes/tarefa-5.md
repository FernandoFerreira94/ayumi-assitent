# Task 5: Pílula, aba no sino e busca

**Files:**
- Create: `src/features/recent-actions/RecentPill.tsx`, `RecentPillSlot.tsx`
- Modify: `src/components/ui/PageShell.tsx`, `src/features/notifications/NotificationsSheet.tsx`, `src/features/search/catalog.ts`, `src/features/search/BuscaVidro.tsx` (linha 131) e `src/features/search/SearchHost.tsx` (linha 90): hoje qualquer `action` abre Novo agendamento; passe a separar pelo valor nos dois, `src/app/globals.css` (`.pilula-recente`)
- Test: `tests/unit/recent-pill.test.tsx`, `tests/e2e/ultimas-acoes.spec.ts`

**Interfaces**
- Consumes: `loadRecentActions(tx, me, now, 1)`, `PILL_MS`, `openRecentActions`, `RecentList`, `loadRecent`.
- Produces: `RecentPill({ action, readOnly }: { action: { id: string; at: string; title: string } | null; readOnly: boolean })`; `RecentPillSlot()` (server, em `Suspense` com `fallback={null}` no `PageShell`).

Comportamento:
- **Pílula:** ícone `undo` + título com o primeiro nome ("Marcou Ana"). `aria-label` "Últimas ações: Marcou Ana Souza". Some `PILL_MS` depois de `at` (tempo contado de `at`, não da montagem), ao ser tocada e enquanto houver folha ou teclado aberto. Não volta para o mesmo `id` depois de tocada (`sessionStorage`). Falha ao carregar = sem pílula, nunca erro na tela. Conta só consulta: sem pílula.
- **Lugar:** fixa à esquerda, 12 px acima da barra de baixo (`--tab-h` e `--tab-bottom`), abaixo dela em `z-index`; no desktop, canto inferior esquerdo do conteúdo, depois do menu lateral. Confira em `/calendario` que não encosta no `TodayFab` e na conversa que não cobre o campo de mensagem. Entrada de 0,28 s com `--ease`; com "reduzir movimento", sem animação.
- **Sino:** `ui/Abas` "Avisos" e "O que eu fiz" acima da lista. A segunda busca com `loadRecent()` no primeiro toque e mostra `RecentList` com `expandable={false}`: Desfazer funciona ali; tocar na linha fecha o sino e chama `openRecentActions(id)` (o `<dialog>` modal cobriria a folha). "Marcar todas como lidas" só na aba Avisos. O número do sino não muda.
- **Busca:** id `ultimas-acoes`, título "Últimas ações", subtítulo "Ver e desfazer o que você fez", ícone `undo`, palavras "desfazer", "voltar", "errei", "engano", "historico", "ultimo", "refazer"; `action: "ultimas-acoes"`.

- [ ] **Step 1: testes que falham** (relógio falso): some aos 5 min de `at`; `at` de 6 min atrás não aparece; tocar chama `openRecentActions` com o `id` e some; ação nova aparece depois da anterior ser tocada; `readOnly` não mostra.
- [ ] **Step 2:** FAIL. **Step 3:** implementa. **Step 4:** `pnpm test tests/unit/recent-pill.test.tsx tests/unit/search-catalog.test.ts` → PASS.
- [ ] **Step 5: e2e:** marcar um horário mostra "Marcou Ana" **sem recarregar a página**; tocar abre a lista na linha dela; sino → "O que eu fiz" → tocar na linha abre a folha e fecha o sino; busca "desfazer" abre a folha. Se a pílula não atualizar sem recarregar, chame `router.refresh()` no ponto que faltou, não crie consulta repetida.
- [ ] **Step 6:** prints em 390 e 1280 px, com e sem vidro, em `/agenda`, `/calendario` e `/clientes`. Passe `webcode-design-review` e corrija o que for alto.
- [ ] **Step 7:** commit `feat(ultimas-acoes): pílula, aba no sino e busca`.
