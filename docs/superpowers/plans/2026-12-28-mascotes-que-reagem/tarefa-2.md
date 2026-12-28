# Tarefa 2: o mascote do Painel reage

**Files**
- Create: `src/components/brand/humor.ts`, `src/components/brand/useHora.ts`, `tests/unit/humor.test.ts`
- Modify: `src/features/appointments/DayHero.tsx`, `src/app/globals.css`, `docs/modulos/agenda/paineis.md`
- Test: `tests/unit/day-hero.test.tsx`

**Interfaces**
- Consumes: `MascotMood`, `Objeto` (tarefa 1).
- Produces:
  - `type Humor = { mood: MascotMood; objeto?: Objeto }`, `type Dia = "normal" | "cheio" | "livre" | "fim"`.
  - `diaDe(b: Pick<Briefing, "active" | "allDone">, freeToday: string[] | null | undefined): Dia`.
  - `humorAgora(e: { recebeu: boolean; toques: number; dia: Dia; hora: number | null }): Humor`.
  - `useHora(): number | null` (hora do estúdio; `null` no servidor; confere a cada minuto e ao voltar para o app).

- [ ] **1. Testes que falham** em `humor.test.ts` (base: `recebeu false, toques 0, dia "normal", hora 14`):

| Entrada | Saída |
|---|---|
| base; `hora: null` | `{ mood: "neutral" }` |
| `hora: 6` | `{ mood: "sono", objeto: "cafe" }` |
| `hora: 9` | `{ mood: "happy", objeto: "cafe" }` |
| `hora: 18` | `{ mood: "relax" }` |
| `hora: 21` | `{ mood: "sono" }` |
| `hora: 23` e `4`, também com `dia: "fim"` | `{ mood: "dormindo", objeto: "cobertor" }` |
| `dia: "cheio"` | `{ mood: "estrela" }` |
| `dia: "livre"` | `{ mood: "relax", objeto: "agua" }` |
| `dia: "fim"` | `{ mood: "orgulho", objeto: "festa" }` |
| `toques: 1, 2, 3, 4` | `wink`, `riso`, `amor`, `tonto` |
| `toques: 1, hora: 23` | `alert`; `toques: 2, hora: 23` é `riso` |
| `recebeu: true` com qualquer toque ou hora | `{ mood: "estrela", objeto: "moeda" }` |

  `diaDe`: `allDone` → `fim`; `active 0` → `livre` (mesmo com `freeToday: []`); `active 3, []` → `cheio`; `active 3, null` e `["15:00"]` → `normal`.
- [ ] **2. Testes que falham** em `day-hero.test.tsx`, trocando o mock do `Mascot` por um `<i data-humor={mood} data-objeto={objeto} />` e fixando a hora com `vi.setSystemTime`:
  - com a prévia, 14h, 4 toques: `wink, riso, amor, tonto`; o 5º volta a `wink`; 3,2 s sem toque volta ao humor de antes.
  - às 22:59 é `sono`; avançando 1 minuto vira `dormindo`.
  - `receivedCents` de 5000 para 9000 com `isToday`: `estrela` + `moeda` por 4 s. Não reage quando: é a primeira tela, o valor cai, `isToday` passa por falso no meio, ou é `null`.
  - com `isToday={false}`: `neutral`, sem objeto.
  - sem a prévia: neutro parado e `wink` no toque, como hoje.
- [ ] **3.** `pnpm vitest run tests/unit/humor.test.ts tests/unit/day-hero.test.tsx`: falha.
- [ ] **4.** Implementar `humor.ts` e `useHora.ts` (`useSyncExternalStore`; `Number(formatTime(new Date()).slice(0, 2))`). A fonte tem `humorAgora` com as ações da prancha; aqui só entra `recebeu`.
- [ ] **5.** `DayHero`: com a prévia, `mood` e `objeto` de `humorAgora`. O toque conta 1 a 4 e zera em 3,2 s, separado do tempo do balão (6 s). `recebeu` compara `receivedCents` com o valor anterior do mesmo dia. `idle` só com `neutral`. Dormindo, a roupa do clima não aparece; com roupa do clima ou data comemorativa, o objeto não aparece (menos `cobertor` e `moeda`). A troca de expressão usa `.mascot-troca` (0,3 s, de `scale(.94)`/opacidade .4), sem animar com "reduzir movimento".
- [ ] **6.** Rodar o passo 3: passa. Rodar `tests/unit/painel-vidro.test.tsx` e `tests/unit/mascot-lines.test.ts`.
- [ ] **7.** Ficha `agenda/paineis.md`: uma linha com a ordem de prioridade e o arquivo `humor.ts`.
- [ ] **8.** Commit `feat(painel): mascote reage à hora, ao dia, ao toque e ao dinheiro`.
