# Tarefa 1: Palco e Cena

**Files:** criar `src/components/entrada/poses.ts`, `Palco.tsx`, `Cena.tsx`, `palco.css` (importado por `Palco.tsx`); testes `tests/unit/entrada-poses.test.ts`, `tests/unit/entrada-palco.test.tsx`.

**Produces:**
```ts
// poses.ts
export type Pose = "cena" | "espia" | "senta";
export type Lugar = { x: number; y: number; s: number }; // x e y do pé do mascote em px; s = escala sobre 236 px
export function lugarDoMascote(d: { pose: Pose; largura: number; altura: number; folha: number; acoes: number }): Lugar;
export function tetoDaFolha(altura: number): number;
// Palco.tsx
export function Palco(p: { children: ReactNode; kind?: MascotKind; onToque?: () => void; reacao?: string | null }): JSX.Element;
// Cena.tsx (a key de quem usa é o passo)
export function Cena(p: {
  pose: Pose; humor?: MascotMood; olhar?: readonly [number, number]; clima?: MascotWeather;
  titulo: string; texto?: ReactNode; topo?: ReactNode; acoes?: ReactNode; children?: ReactNode;
}): JSX.Element;
```
`folha` = altura medida da folha; `acoes` = altura do rodapé quando não há folha.

Valores de `lugarDoMascote` (da prancha, 390x844):

| Pose | x | y | s |
|---|---|---|---|
| cena | largura/2 | altura − acoes − 26 | 1 |
| espia | largura/2 | altura − folha + 34 | 0,86 |
| senta | largura − 82 | altura − folha + 7 | 0,52 |

`cena` encolhe para caber: `s = min(1, (y − 250) / 215)`, com piso de 0,5. `tetoDaFolha(altura) = altura − 210`, piso de 320.

- [ ] **1. Testes de poses (falham).** Em 390x844: `cena` com `acoes` 300 dá `{x:195,y:518,s:1}`; `espia` com `folha` 400 dá `{x:195,y:478,s:.86}`; `senta` com `folha` 480 dá `{x:308,y:371,s:.52}`. Em 375x667, `cena` com `acoes` 300 dá `s` maior ou igual a 0,5 e menor que 1. `tetoDaFolha(844)` = 634; `tetoDaFolha(500)` = 320.
- [ ] **2. Implementar `poses.ts`.** `pnpm vitest run tests/unit/entrada-poses.test.ts` passa.
- [ ] **3. Testes do palco (falham)**, com Testing Library:
  - trocar a `Cena` de key `a` para `b` mantém o mesmo nó `[data-mascote]` (`toBe` no elemento);
  - logo após a troca existe um `[data-fantasma]` com `aria-hidden="true"` e `inert`, sem nenhum `id` nem `name` dentro, e `getByRole("heading")` acha só o título novo;
  - depois de 260 ms (relógio falso) não há `[data-fantasma]`;
  - duas trocas seguidas (`a` → `b` → `c`) deixam no máximo um fantasma;
  - o foco vai ao `h1` da cena nova na troca, e **não** na primeira montagem;
  - com `prefers-reduced-motion`, nenhum fantasma é criado.
- [ ] **4. Implementar.** Decisões:
  - `Palco` ocupa `100dvh`, sem rolagem própria; ordem: fundo, mascote, folha, título/topo, conteúdo, fantasma. A `Cena` avisa pose, humor, olhar e altura por contexto, num `useLayoutEffect`.
  - O fantasma é `cloneNode(true)` da camada da cena, feito na limpeza do `useLayoutEffect` da `Cena`, posto na posição em que estava (`getBoundingClientRect`) e removido por tempo. Tire `id`, `name` e `for`; copie `value` dos campos, **menos** os de senha.
  - Conteúdo: `children` dentro de uma área com `overflow-y: auto` e altura máxima `tetoDaFolha`; `acoes` fora dela, sempre à vista. Em `cena` não há folha: `acoes` ficam sobre o fundo.
  - A folha fica em `bottom: var(--kb)`, com teto calculado por `var(--vvh)` quando `html[data-kb]`; nesse estado o mascote fica pequeno atrás da folha e o texto de apoio some. O `reveal` do `KeyboardWatcher` já rola a área.
  - Viagem do mascote: `el.animate` com os quadros da variação A da referência. A altura da folha só é medida depois da troca: se o destino mudar no meio, recriar a animação com a mesma origem e o mesmo `currentTime` (na referência, `viagem`). Sem isso ele anda duas vezes.
  - Mãos só com `pose === "espia"`, mascote `bolha` e humor diferente de `shy` e `peek`.
  - O botão do mascote mantém o nome "Bubbly, toque para brincar" quando há `onToque`; sem ele, o mascote é `aria-hidden`.
  - A partir de `lg` o `Palco` só repassa o conteúdo em coluna, sem fundo, folha nem mascote.
  - Acessório de data: não passar `season={null}`; o palco segue a regra do app.
- [ ] **5.** Os dois arquivos de teste passam. Commit: `feat(entrada): palco único com mascote e folha`.
