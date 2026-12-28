# Tarefa 4: Primeiro acesso, Ajustes e agenda

**Files:** Create `src/features/holidays/HolidaysCard.tsx` · Modify `src/features/onboarding/EntryHours.tsx`, `server.ts`, `src/app/(app)/ajustes/expediente/page.tsx`, `src/features/blocks/BlockCard.tsx`, `src/features/appointments/DaySchedule.tsx`, `src/features/search/catalog.ts` · Test `tests/unit/holidays-card.test.tsx`, `tests/e2e/feriados.spec.ts`

**Interfaces**
- Consumes: `listHolidays`, `placeOf`, `saveHolidaysOff`, `saveHolidayOpen` (Tarefa 2).
- Produces: `<HolidaysCard on place={{ city, state }} holidays={…} canEdit />`; `BlockCard` ganha `holidayDate?: string`.

- [ ] **Step 1: Testes que falham** (tela)
  - Cartão mostra 4 feriados; "Ver o ano todo" mostra todos. Escopo estadual e municipal levam "do estado" e "da cidade".
  - Tocar em "Folga" chama `saveHolidayOpen(data, true)` e vira "Aberto"; erro volta ao anterior com toast.
  - Desligado: a lista some. Sem cidade: "Informe o endereço para incluir os feriados do estado e da cidade" com link para `/ajustes/endereco` (conferir a rota).
  - Com `clients: 2`, a linha diz "2 clientes marcados". `canEdit` falso: só leitura.
  - `EntryHours`: caixa "Folga nos feriados" marcada; ao salvar desmarcada chama `saveHolidaysOff(false)`; marcada chama `true`. Falha nessa chamada mostra o erro e não avança.
  - `BlockCard` com `holidayDate`: botão "Abrir para atendimento"; Desfazer chama `saveHolidayOpen(data, false)`; nunca chama `deleteBlock`.
- [ ] **Step 2:** rodar → FAIL.
- [ ] **Step 3: Implementar.** Usar `Switch`, `Botao`, `TileTitle` e o vidro do cartão vizinho. O cartão vem depois do formulário e fora do `<form>`. Botão Folga/Aberto com `aria-pressed`, alvo ≥ 44 px, ícone além da cor. `EntryHours` só mostra a caixa a quem tem `salon.settings`. PR 593 (Ajustes em abas) mexe na mesma tela: partir da main do dia.
- [ ] **Step 4: Busca:** entrada "Feriados" → Ajustes › Expediente (termos: feriado, folga, Natal, Carnaval).
- [ ] **Step 5: e2e** (iPhone 15 e 1440 px): ligar, abrir um feriado em Ajustes, ver vagas nesse dia, voltar a folga pela agenda. Print das três telas em `/mnt/project-files/feriados-folga/`.
- [ ] **Step 6: Commit** `feat(feriados): opção no primeiro acesso, em Ajustes e na agenda`
