# Tarefa 1: rostos por receita, 8 novos e expressões

**Files**
- Create: `src/components/brand/Receitas.tsx`, `tests/unit/receitas.test.tsx`
- Modify: `src/components/brand/{Mascot,MascotBodies,Rostos}.tsx`, `mascots.ts`, `mascot-themes.css`, `src/app/globals.css`, `src/features/salon/MascotChooser.tsx`, `scripts/mascot-board.tsx`, `docs/modulos/marca-ui.md`
- Test: `tests/unit/{mascots.test.ts,rostos.test.tsx,mascot-picker.test.tsx}`

**Interfaces**
- Produces:
  - `MascotMood` ganha `"sono" | "dormindo" | "estrela" | "amor" | "riso" | "tonto" | "orgulho" | "relax" | "curioso"`.
  - `type Objeto = "cafe" | "caderno" | "lupa" | "moeda" | "cobertor" | "festa" | "agua"` e a prop `objeto?: Objeto` em `Mascot`.
  - `rostoReceita(kind: MascotKind, mood: MascotMood, id: string): React.ReactNode | null`.
  - `HUMOR_ATUAL: Partial<Record<MascotMood, MascotMood>>` em `Receitas.tsx`: `estrela`, `amor`, `riso` → `happy`; `orgulho`, `relax`, `sono`, `dormindo`, `curioso` → `neutral`; `tonto` → `worried`.
  - `NOVOS: readonly MascotKind[]` em `mascots.ts`: `careca, bigode, dreads, black, ondas, flor, perola, pompom`.

- [ ] **1. Testes que falham** (`receitas.test.tsx`), com `setGlassPreview` de `@/features/glass/useGlass`:
  - para todo `MASCOTS` e todos os humores novos + `neutral, happy, wink, worried, alert, thinking, focused, sad`: com a prévia, `<Mascot kind mood season={null}>` não tem `undefined` nem `NaN` no HTML e difere do `neutral`.
  - sem a prévia: `<Mascot kind="caramelo" mood="estrela">` é igual a `mood="happy"` (compare depois de trocar os ids do `useId`), e `kind="caramelo" mood="neutral"` com e sem prévia são diferentes.
  - sem a prévia, `<Mascot kind="flor">` usa a receita (não contém o caminho `M249.7 293.05` do sorriso comum).
  - `objeto="cafe"`: aparece com `size={80}`, some com `size={34}` e some sem a prévia.
  - `mascot-picker.test.tsx`: aba Feminino mostra "Flor" só com a prévia; se `current` é `flor`, ela aparece mesmo sem a prévia.
- [ ] **2.** `pnpm vitest run tests/unit/receitas.test.tsx tests/unit/mascots.test.ts tests/unit/mascot-picker.test.tsx`: falha.
- [ ] **3.** Copiar da fonte `Receitas.tsx` e os 8 `case` de `MascotBodies.tsx`; as 8 linhas de `MASCOTS` e os 8 emojis; os 8 blocos de `mascot-themes.css` (uma propriedade por linha, como o arquivo) e os 8 na regra `.splash-kind`. Conferir com `diff` que o resto da fonte é igual ao da main; o que a main mudou depois vale. Não trazer as mudanças do `Mascot.tsx` da fonte por cópia: aplicar as do passo 4.
- [ ] **4.** `Mascot.tsx`: `const receita = useGlassPreview() || NOVOS.includes(kind)`; `const humor = receita ? mood : (HUMOR_ATUAL[mood] ?? mood)`; `proprio = rosto(kind, humor, id) ?? (receita ? rostoReceita(kind, humor, id) : null)`; todo uso de `mood` no componente passa a `humor`. `OBJETO[objeto]` é desenhado antes de `children`, só com `receita` e `size >= 40`. Em `Rostos.tsx`, os 9 humores novos devolvem `null` no começo (como na fonte), senão Capivara e Papagaio caem no neutro.
- [ ] **5.** `globals.css`: classes `mx-*` e `@keyframes mx-*` de `pagina.css`, renomeadas `mascot-x-*` (também em `Receitas.tsx`), dentro do mesmo `@media (prefers-reduced-motion: no-preference)` dos gestos `mascot-g-*`.
- [ ] **6.** `MascotChooser`: `shown` tira os `NOVOS` quando não há prévia, menos o `current`.
- [ ] **7.** Rodar o passo 2 e `pnpm vitest run tests/unit/mascot-3d.test.tsx tests/unit/rostos.test.tsx tests/unit/assistant-screen.test.tsx`: passam.
- [ ] **8.** Conferir com os olhos por `scripts/mascot-board.tsx` (acrescentar os 9 humores e os 7 objetos; ligar a prévia com `setGlassPreview(true)`): os 34 em 100 px e 34 px, com gorro de Natal e touca do frio nos 8 novos. O gorro não pode cobrir os olhos; ajustar `dy`/`hatDy` do corpo se cobrir. Comparar com `grade` da prancha.
- [ ] **9.** Ficha `marca-ui.md`: 34 mascotes, linhas dos novos na tabela, 19 humores, `Receitas.tsx`, prop `objeto` e a chave. Corrigir o comentário de `mascots.ts` ("o rosto é o mesmo em todos").
- [ ] **10.** Commit `feat(marca): rosto próprio nos 34 mascotes, 8 novos e expressões`.
