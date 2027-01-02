# Tarefa 2: movimento entre telas

**Provado no navegador (build de produção):** `<ViewTransition>` num `template.tsx` anima a ida, com a tela nova já em esqueleto; `history.back()` **não** abre transição; o `root` ganha um esmaecer padrão que precisa ser desligado.

**Files:** criar `src/features/duet/{rumo.ts,mover.ts,PaginaMovel.tsx}`, `src/app/(app)/template.tsx`; modificar `duet.css`, `(app)/layout.tsx`, `src/components/nav/BackButton.tsx`; testar em `tests/unit/duet-rumo.test.ts`, `tests/unit/duet-mover.test.ts`.

**Consumes:** `useDuet`.

**Produces:**
```ts
// rumo.ts (puro)
export type Rumo = "frente" | "volta" | "cresce" | "encolhe" | "entra" | "sai" | "troca";
export type Origem = { l: number; t: number; w: number; h: number; r: number };
export const ABAS: readonly string[];                       // ["/conversa","/agenda","/calendario","/clientes"]
export const CIRCULOS: readonly string[];                   // ["/financeiro","/meu-caixa"]
export const ehRaiz: (path: string) => boolean;
export function rumoDe(a: { de: string; para: string; por: "barra" | "menu" | "conteudo" }): Rumo;
export const rumoDaVolta: (ida: Rumo | undefined) => Rumo;  // cresce→encolhe, resto→sai
// mover.ts (cliente)
export function marcar(rumo: Rumo, origem?: Origem): void;  // põe data-rumo e --o-l/-t/-w/-h/-r no <html>
export function limpar(): void;
export function voltarDuet(voltar: () => void): void;       // desempilha e anima
export function MoverHost(): null;                          // ouve cliques em <a> internos
```

- [ ] **Teste `rumoDe`:** `/agenda→/clientes` barra = `frente`; `/clientes→/agenda` = `volta`; `/agenda→/financeiro` = `cresce`; `/financeiro→/agenda` = `encolhe`; qualquer para `/servicos` por menu = `troca`; `/clientes→/clientes/espera` por conteúdo = `cresce`; aba a partir de tela de dentro (`/servicos→/agenda`, barra) = `sai`. `rumoDaVolta("cresce")` = `encolhe`, `rumoDaVolta(undefined)` = `sai`.
- [ ] **Teste `mover`** (jsdom): clicar num `<a href="/clientes">` interno com a chave ligada grava `data-rumo`; não grava em `target=_blank`, link de outro domínio, `#`, `download`, mesma rota com só a busca mudando, clique com ctrl/meta, nem com a chave desligada. Dois `marcar` seguidos deixam só o último. `limpar` tira atributo e variáveis. `voltarDuet` sem `document.startViewTransition` chama `voltar` na hora.
- [ ] **`PaginaMovel`**: `<ViewTransition enter={c} exit={c} default="none">` com `c = duet ? "pagina" : "none"`; o invólucro é sempre o mesmo `div.pagina-vt`, para a chave não remontar a página. `template.tsx` só o usa.
- [ ] **`MoverHost`** escuta `click` em captura no `document`. `origem` = elemento marcado com `[data-origem]`, senão o próprio link, na régua da janela. Empilha `{ rumo, origem }` por navegação para dentro; aba zera a pilha. Limpa `data-rumo` no fim da transição (`document.activeViewTransition?.finished` quando existir; senão 900 ms depois da troca de `pathname`). Navegação sem marca deixa `data-rumo` ausente, e sem ele o CSS não anima.
- [ ] **Voltar:** `BackButton` e o topo chamam `voltarDuet(() => router.back())`. Ele põe `data-rumo` e `data-rumo-mao`, chama `document.startViewTransition(async () => { voltar(); await trocouDeRota(700) })`. Com `data-rumo-mao`, `.pagina-vt` recebe `view-transition-name: pagina-mao`. Se a rota não trocar em 700 ms, segue sem animar. Só no aparelho com a chave; sem ela, `router.back()` como hoje.
- [ ] **CSS:** `::view-transition-group(root)`, `old(root)`, `new(root)` sem animação; `::view-transition{pointer-events:none}`; `.palco` recebe o fundo da página. Regras de `referencia/motor.ts.txt` reescritas em `@keyframes` para `old/new(.pagina)` e `(pagina-mao)`: `frente/volta` deslocam `calc(100% + 18px)`; `cresce` recorta com `clip-path: inset(...)` das variáveis da origem e a antiga vai a `scale(.93) brightness(.9)`; `encolhe` inverte, com a antiga por cima (`z-index`). Topo e barra têm nome próprio só enquanto há `data-rumo`, para ficarem parados por cima.
- [ ] **Navegador:** roteiro em `/tmp` que mede, em `next start` a 393 px: ida por aba, círculo, item, voltar, dois toques seguidos. Cada um: nome da animação certo, fim < 900 ms, `data-rumo` ausente 1 s depois, `scrollY` da volta igual ao da saída.
- [ ] Commit: `feat(duet): páginas deslizam para o lado e crescem do toque`.
