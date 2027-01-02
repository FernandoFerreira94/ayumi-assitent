# Tarefa 14: folhas que nascem do item, Desfazer no balão e PR C

**Files:** criar `src/features/duet/nascer.ts`; modificar `src/components/ui/Gaveta.tsx` (ou o wrapper do vaul em uso), `RecentPillSlot.tsx`, `features/recent-actions`, `duet.css`; testar em `tests/unit/duet-nascer.test.ts`, `tests/e2e/duet-folhas.spec.ts`.

**Produces:** `origemDoToque(): Origem | null` (último toque dos últimos 600 ms, com o elemento ainda na tela e com até 70% da altura da janela); `atributosDeNascer(o: Origem | null): { "data-nasce"?: ""; style?: CSSProperties }`.

- [ ] **Teste:** toque velho, elemento removido ou grande demais → `null`; sem chave → `{}`; com origem → variáveis `--o-*`.
- [ ] **Folha:** com `data-nasce`, a entrada usa `clip-path` e `translate` do item até o lugar em 480 ms; ao fechar por botão ou Esc, volta se o item ainda estiver visível; arrastar para fechar continua sendo do vaul. Nenhuma mudança no que a folha contém.
- [ ] **Desfazer:** no duet a pílula "Últimas ações" não aparece; a mesma ação chama `falar({ texto, ms: 6000, acao: { rotulo: "Desfazer", fazer } })`. "Últimas ações" completo continua no sino e no menu.
- [ ] **E2E:** tocar num horário abre a folha e fechar volta; criar cliente mostra "Desfazer" no balão e desfaz; com reduzir movimento, só esmaece.
- [ ] Fichas, guia, `graphify update .`, conferência final do README, **PR C em rascunho**. Avisar o coordenador que as telas reais estão prontas para o tópico do site e das lojas.
