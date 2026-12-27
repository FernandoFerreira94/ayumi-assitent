# Busca com o campo embaixo: plano

**Desenho:** `docs/superpowers/specs/2026-12-26-busca-campo-embaixo-design.md`. Execução direta (aprovada em 26/12).

**Arquitetura:** no celular, a `ScreenSearch` (que já tem lista, teclado e leitor de tela) ganha o modo `baixo`
(lista e campo invertidos) e, na conta com vidro, `comDados` (clientes, serviços e filtros). Tablet e computador
seguem como estão.

1. Teste: `tests/unit/search-host.test.tsx` e um caso de clientes/filtros com `comDados`; vê falhar.
2. `useData` sai de `BuscaVidro.tsx` para `features/search/use-search-data.ts`.
3. `SearchHost.tsx`: modo `baixo` + `comDados`; no celular a `BuscaVidro` deixa de ser usada.
4. `globals.css`: saem as regras de teclado da `.busca-vidro` (só o celular precisava delas).
5. `vidro-padrao.spec.ts`: campo colado no teclado, resultados acima; `docs/modulos/busca.md`.
