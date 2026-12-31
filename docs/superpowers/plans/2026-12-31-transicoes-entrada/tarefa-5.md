# Tarefa 5: abertura do app unida à folha que cresce

Spec: seção "Abertura do app". Pedido do usuário em 31/12, 10h38.

**Files:** criar `src/components/entrada/viagem.ts`, `src/components/brand/abertura.ts`; modificar `src/components/brand/Splash.tsx`, `src/components/entrada/Palco.tsx`, `src/components/entrada/palco.css`, `src/app/globals.css` (bloco do splash), `src/app/login/LoginForm.tsx` (mascote do painel no computador), `src/features/appointments/DayHero.tsx` (só o atributo). Testes: `tests/unit/abertura.test.ts`, `tests/e2e/splash.spec.ts`.

**Produces:**
- `quadrosDaViagem(de, para, meio?)`: os quadros da viagem do mascote (afunda, desfoca, reaparece), usados pelo `Palco` e pelo splash.
- `html[data-abertura]`: existe enquanto o splash segura a tela. O palco pausa as entradas (título, botões, topo) enquanto ele existir.
- `data-abertura-alvo`: marca o mascote que recebe o do splash (palco, painel do login no computador, topo do Painel).

- [ ] **1. Teste (falha):** `emRelacao(de, para, escala)` devolve o deslocamento e a escala que põem o alvo em cima do mascote do splash; `alvoDaAbertura()` ignora alvo escondido; `esperaDaAbertura` respeita mínimo e máximo.
- [ ] **2. Viagem** extraída do `Palco` sem mudar o movimento.
- [ ] **3. Splash** novo: começo em CSS, entrega em JS (palco ou folha), com espera, reserva sem JS e reduzir movimento.
- [ ] **4. e2e:** no login, o splash some, há um mascote só, o título fica visível e "Continuar com o Google" responde; no Painel, com conta, o splash some e o mascote do topo fica visível; recarregar não repete.
- [ ] **5.** Conferir quadro a quadro nos dois finais, em 390x844 e 1440x900, com Bolha e Topete.
