# Tarefa 4: passagem entre rotas, conferência e PR

**Files:** modificar `src/app/primeiro-acesso/loading.tsx`, `src/app/login/page.tsx` (fallback do Suspense), `src/components/entrada/palco.css`; docs `docs/modulos/plataforma.md`, `docs/modulos/marca-ui.md`; novidades do app, se a ficha pedir.

- [ ] **1. Carregamento:** as duas telas de espera passam a mostrar o fundo do palco e o mascote em `espia`, com `LoadingRegion` e o mesmo rótulo. Nada de esqueleto claro no meio da passagem. Conferir que o mascote certo aparece (o `data-mascot` do `<html>` já vem do aparelho).
- [ ] **2. View Transitions entre documentos:** `@view-transition { navigation: auto }` entregue **só** no `/login` e no `/primeiro-acesso` (um `<style>` na página, não no `globals.css`), com `view-transition-name` no mascote e no fundo. Checar que não briga com `glass-sweep.ts` (`html[data-sweep]`). Navegador sem suporte: nada muda. Com reduzir movimento: desligado.
- [ ] **3. Conferência visual** com a skill `webcode-design-review`, em 390x844, 375x667, 820x1180 e 1440x900, com Bolha, Topete e Mel (primária clara: conferir contraste AA do texto branco sobre o fundo e, se falhar, escurecer o topo do degradê por `color-mix`). Com e sem a chave do vidro. Congelar as animações em 60, 160, 280, 420 e 560 ms em login → criar conta e nome → estabelecimento: mascote sem salto, texto antigo parado no lugar.
- [ ] **4. Medir** com CPU 4x mais lenta: a passagem não pode passar de 50 ms num quadro só. Se passar, `flat` no mascote durante a viagem.
- [ ] **5. Docs:** atualizar as duas fichas (palco, cenas, poses, textos novos) e rodar `graphify update .`.
- [ ] **6. Fechar:** `pnpm typecheck`, `pnpm lint`, `pnpm test` e os e2e tocados, uma vez, no fim. Prints de antes e depois no PR. Tirar o PR do rascunho e mergear com o CI verde (regra do projeto; não há migration).
