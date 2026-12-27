# Tarefa 4: Painel e "Agendado!" com a voz

**Files**
- Modify: `src/features/appointments/mascot-lines.ts`, `briefing.ts`, `DayHero.tsx`, `BookingOverlay.tsx`, `src/app/(app)/agenda/page.tsx`
- Test: `tests/unit/mascot-lines.test.ts`, `tests/unit/day-hero.test.tsx`, `tests/unit/booking-voice.test.tsx` (novo), teste atual do briefing

**Interfaces**
- Consumes: `speak`, `useBond`, `useMascotKind`.
- Produces: `Briefing` ganha `active: number`, `allDone: boolean`, `morning: boolean` (antes das 12h no fuso do estúdio); `DayHero` ganha `name?: string | null` (primeiro nome de quem está logado).
```ts
type Say = (moment: Moment, vars?: VoiceVars) => string | null;
/** Fala que abre o dia, antes do resumo; null = começa pelo resumo. */
export function openingLine(b: Pick<Briefing, "active" | "allDone" | "morning">, isToday: boolean, name: string | null, say: Say): string | null;
// moneyLines(..., hidden, say?) e agendaLines(facts, active, say?): sem `say`, tudo como hoje
```

- [ ] **1. Testes que falham:**
  - `openingLine`: hoje, manhã, 7 atendimentos = "Bom dia" do mascote; com 1 atendimento, à tarde ou outro dia = `null`; todos concluídos hoje = "Fim do dia", a qualquer hora; `active = 0` = `null`.
  - `moneyLines` com `say`: troca só a linha do recebido hoje; com `hidden` o resultado é igual ao de hoje, sem voz; `receivedCents` 0 ou `null` não fala.
  - `agendaLines` com `say`: 1 livre = "Horário livre" com a hora; 2 ou mais = texto atual (informa quantos); nenhum livre e `active > 0` = "Agenda cheia"; nenhum livre e `active = 0` = não fala de vagas; `freeToday: null` = não fala de vagas; amanhã = texto atual.
  - `DayHero`: com Gorila e nível 2, a primeira fala é a voz e a segunda é o resumo; com `caramelo`, a primeira é o resumo.
  - `BookingOverlay`: `ok` com Mia nível 1 = "Agendado. De nada."; `caramelo` = "Agendado!"; `warn` e `error` sempre com o texto atual.
- [ ] **2.** Rodar os quatro arquivos: falham.
- [ ] **3.** Implementar. `DayHero` monta `say` com `useMascotKind()` e `useBond().level`. O toque no mascote mostra `mood="wink"` enquanto o balão daquele toque está aberto; fala automática segue `neutral`. Rótulos do botão: trocar "da Bolha"/"a Bolha" por "do mascote"/"o mascote" e ajustar os testes que buscam por eles.
- [ ] **4.** Testes passam. `pnpm test` inteiro e e2e de agenda.
- [ ] **5.** Prints em 390 e 1280, com e sem Liquid Glass: fala mais longa no balão ("Bom dia" da Bolha íntima), "Agendado! Amo ver essa agenda crescer." sem cortar nem empurrar o botão.
- [ ] **6.** Commit `feat(painel): o mascote fala com a própria voz`.
