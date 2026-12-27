# Tarefa 1: rostos próprios, Capivara e Papagaio

**Files**
- Create: `src/components/brand/Rostos.tsx`
- Modify: `src/components/brand/Mascot.tsx`, `MascotBodies.tsx`, `mascots.ts`, `mascot-themes.css`, `src/app/globals.css`, `scripts/mascot-board.tsx`, `docs/modulos/marca-ui.md`
- Test: `tests/unit/mascots.test.ts`, `tests/unit/rostos.test.tsx` (novo)

**Interfaces**
- Produces: `rosto(kind: MascotKind, mood: MascotMood, id: string): React.ReactNode | null` (`null` = usar o rosto atual); ids `"capivara"` e `"papagaio"` em `MASCOTS`, grupo `animais`.

**Contexto:** na prancha, `rosto` ignorava humores que não desenhou e devolvia o rosto neutro. No app isso esconderia "pensando" e "aviso". Capivara e Papagaio não podem usar o rosto de reserva: o focinho e o bico ficam onde ele desenha a boca.

- [ ] **1. Testes que falham** em `rostos.test.tsx`:
  - `rosto("caramelo", "neutral", "x")` é `null`.
  - para `bolha`, `gorila`, `mia`, `topete`: `neutral`, `happy`, `wink`, `sad` não são `null`; `shy` e `peek` são `null`.
  - para `capivara` e `papagaio`: os 10 valores de `MascotMood` não são `null`.
  - para cada um dos 6, o SVG de `<Mascot kind mood="alert">` e o de `mood="thinking"` são diferentes do de `mood="neutral"`.
  - em `mascots.test.ts` os testes atuais já cobram CSS e splash dos dois novos.
- [ ] **2.** `pnpm vitest run tests/unit/rostos.test.tsx tests/unit/mascots.test.ts`: falha.
- [ ] **3.** Trazer da fonte: `Rostos.tsx` inteiro; os dois `case` novos de `MascotBodies.tsx`; as 2 linhas de `MASCOTS`, os emojis 🦫 e 🦜; os 2 blocos de `mascot-themes.css`. Trocar as tags pelo padrão da lista: "Capivara com laranja na cabeça, cacau" e "Papagaio tagarela, verde-limão". Acrescentar os 2 à regra `.splash-kind` do CSS como os demais.
- [ ] **4.** Em `Mascot.tsx`, `const proprio = rosto(kind, mood, id)`; com ele, não desenhar `face` nem `mouth`. Bochecha: fora dos `masculino`, da Capivara e do Papagaio (têm a própria). Tirar o `as never` da prancha e tipar com `MascotKind`/`MascotMood`.
- [ ] **5.** Humores que faltam na Capivara e no Papagaio, com os mesmos olhos e boca/bico do `neutral`: `worried` = `sad`; `alert` = olhos 25% maiores, sobrancelha alta, boca em "o" (bico aberto no Papagaio); `thinking` = pupilas para cima e à direita; `focused` = pupilas para baixo, boca reta; `shy` = olhos fechados; `peek` = um olho fechado.
- [ ] **6.** Animações dos gestos (`g-coracao`, `g-vapor`, `g-punho`, `g-atraso`, `g-brilho`, `g-agua`, `g-bico`, `g-som` e seus `@keyframes`): copiar do `@media(prefers-reduced-motion:no-preference)` de `prancha-turma.tsx` para `globals.css`, com prefixo `mascot-` nos nomes de classe e de keyframe.
- [ ] **7.** Rodar os testes do passo 2: passam. Rodar `pnpm test`.
- [ ] **8.** Conferir com os olhos, usando `scripts/mascot-board.tsx`: os 6 nos 10 humores em 200 px e em 34 px, com gorro de Natal e com roupa de frio. Se o gorro cobrir a laranja, esconder `g-fruta` quando houver chapéu. Anexar o print ao PR.
- [ ] **9.** Ficha `marca-ui.md`: 26 mascotes, "o rosto é o mesmo em todos" passa a "o rosto é o mesmo, menos nos 6 de `Rostos.tsx`"; mesma correção nos comentários de `mascots.ts` e `moods.ts`.
- [ ] **10.** Commit `feat(marca): rosto próprio em 6 mascotes, Capivara e Papagaio` e PR A.
