# Tarefa 3: aba "O que eu fiz" em accordion

**Files**
- Modify: `src/features/recent-actions/RecentTab.tsx`, `RecentList.tsx`, `RecentRow.tsx`, `src/components/ui/Conferencia.tsx`, `src/features/notifications/NotificationsSheet.tsx`
- Test: `tests/unit/notifications-recent-tab.test.tsx`, `tests/unit/recent-actions-ui.test.tsx`

**Consumes:** `useSinoPausa`, `Remarcar`, `onOpenChange` das folhas (tarefa 2).

**Produces**
```ts
// Conferencia.tsx: o mesmo miolo sem a folha, para dentro de um card
export function ConferenciaNoLugar(p: Omit<Props, "open" | "nested">): ReactNode; // role="alertdialog", foco no Voltar, mesma trava de 500 ms
// RecentRow/RecentList: troca `expandable` + `onAsk` por
lugar: "folha" | "sino";
onFolha?: (aberta: boolean) => void; // só no sino: pausar e voltar
```

**Decisões**
- `lugar="folha"` fica idêntico ao de hoje (pílula, busca e folha não mudam).
- `lugar="sino"`: cabeçalho só com setinha; corpo com situação, informações (Serviço, Horário, Valor, "Você marcou": quando), principal, grupo e a frase do bloqueio. O horário da ação sai do card fechado: hoje "10h · 7h29" confunde.
- Frases: `Mais de 24 h` vira "Não dá mais para desfazer: passou de 24 h."; os outros motivos, "Não dá para desfazer: " mais o motivo em minúscula. Fica em `rules.ts` como `reasonSentence(text: string): string`.
- Lote abre só com a frase, sem ações.
- O resultado (`Outcome`) aparece na linha como hoje. Erro do Desfazer e do Cancelar no sino vai para o card, não para o `notify`.
- O `Corpo` da `Conferencia` usa `Drawer.Title`/`Description`, que só existem dentro da folha: receber os dois elementos por parâmetro.
- `openRecentActions` continua para a pílula e a busca.

- [ ] **1. Testes:** trocar os casos "Desfazer fecha o sino" e "tocar na linha fecha o sino" por: a linha abre no lugar com o diálogo aberto; Desfazer mostra o resumo dentro do card, chama `undoRecent("e:1", false, selo)` só no último botão e mostra "Refazer"; `CHANGED` mantém o resumo com o aviso; ação com mais de 24 h mostra a frase inteira e, aguardando, "Confirmar horário"; lote sem botões; Editar esconde o sino e o traz de volta na mesma aba e linha. Os testes da folha passam sem mudança.
- [ ] **2. Rodar** os dois arquivos: os novos falham.
- [ ] **3. Implementar.**
- [ ] **4. Rodar** `pnpm vitest run tests/unit/notifications-recent-tab.test.tsx tests/unit/recent-actions-ui.test.tsx tests/unit/recent-pill.test.tsx`: passam. **Commit:** `feat(sino): o que eu fiz abre e resolve no card`.
