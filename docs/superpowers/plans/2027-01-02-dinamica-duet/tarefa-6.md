# Tarefa 6: encaixe das telas, e2e e PR A

**Files:** criar `tests/e2e/duet-casca.spec.ts`; modificar o que a conferência apontar em `duet.css`; `docs/modulos/` (ficha da navegação), `docs/regras-ui.md`, `Receitas.tsx`/`globals.css` (lupa).

- [ ] **Conferência das telas** em 375x667 e 393x852: as rotas de `navFor`, as seções de Ajustes, um dia do calendário, espera, perfil. Roteiro em `/tmp` mede em cada uma: título visível abaixo do topo; nenhum sticky por baixo do topo (`top` ≥ `--topo-h`); nada de largura maior que a tela; último elemento acima da barra no fim da rolagem. Corrigir em `duet.css`, por variável.
- [ ] **Folhas:** abrir agendar, vender, despesa e avisos no duet: a folha fica por cima do topo e da barra; o campo em foco não fica sob o teclado (usar o teclado falso que o repositório já tem nos e2e).
- [ ] **Lupa do mascote:** `mascot-x-balanca` passa a mover com `translate`, que não apaga o `transform` da posição.
- [ ] **E2E** (conta `e2e-duet`): abas deslizam e a URL acompanha; círculo abre Financeiro e voltar devolve; menu abre, navega e fecha; campo some com as abas; sino abre a folha; em 820 px a casca não aparece e o menu lateral continua; conta comum continua com a barra antiga.
- [ ] Fichas, `graphify update .`, conferência final do README.
- [ ] Commit, push, **PR A em rascunho** "Duet: casca nova só para contas da plataforma", com imagens do app real.
