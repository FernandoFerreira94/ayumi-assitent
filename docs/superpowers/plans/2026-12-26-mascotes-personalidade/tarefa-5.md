# Tarefa 5: Meu perfil, nível e "Mais formal"

**Files**
- Modify: `src/features/salon/MascotPicker.tsx`, `src/features/search/catalog.ts`, `docs/modulos/marca-ui.md`, `docs/modulos/perfil-ajustes.md`
- Test: `tests/unit/mascot-picker.test.tsx` (novo)

**Interfaces**
- Consumes: `useBond`, `setBond`, `saveMascotFormal`, `BOND_NAMES`, `BOND_DAYS`, `speak`.

**Antes:** ler `docs/regras-ui.md` inteiro.

- [ ] **1. Testes que falham:**
  - Gorila com 12 dias: aparece "Amigo" e "Faltam 28 dias de uso para Íntimo".
  - 39 dias: "Falta 1 dia de uso para Íntimo". 40 dias: "Íntimo", sem contagem.
  - `caramelo`: não aparecem nível nem "Mais formal".
  - Ligar "Mais formal": chama `saveMascotFormal(true)`, a linha vira "Sempre no jeito de recém-chegado"; se a action falhar, o interruptor volta e `notify.error` é chamado.
- [ ] **2.** Rodar: falha.
- [ ] **3.** Implementar no cartão "Mascote e cores", abaixo do botão Trocar: linha do nível e interruptor já usado em Ajustes, com título "Mais formal" e texto "O mascote fala sem brincadeiras.". Área de toque de 44 px, estado salvando.
- [ ] **4.** Busca: "mais formal", "intimidade" e "jeito de falar" levam a Meu perfil.
- [ ] **5.** Testes passam. `pnpm typecheck && pnpm lint && pnpm test`; prints em 390 e 1280.
- [ ] **6.** Fichas dos módulos atualizadas (tabela `mascot_bonds`, `mascot_formal`, voz, níveis). Commit `feat(perfil): intimidade com o mascote e modo mais formal` e PR B.
