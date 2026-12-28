# Tarefa 6: Fechar e provar

**Files:**
- Create: `docs/modulos/vendas.md`
- Modify: `docs/modulos/{README,_ligacoes,produtos,financeiro}.md`

- [ ] **Step 1:** ficha curta de Vendas (tabelas, travas, estados, quem chama `settleSale`, `MP_SALE_QR`) e atualização das outras. Tirar o "ainda não existe" de Produtos.
- [ ] **Step 2:** uma vez, depois da última edição, com a saída em arquivo: `pnpm typecheck`, `pnpm lint`, `pnpm test`. Falhou: repetir só o que falhou.
- [ ] **Step 3:** `graphify update .`, commit, PR em rascunho. O corpo avisa que há migration e que o merge espera a confirmação do responsável.
- [ ] **Step 4: prova com Pix real**, combinada com o responsável, depois do merge e com `MP_SALE_QR` ainda desligado para o público. Ele escolhe o ambiente e liga a variável no app e no worker. Produto de teste de R$ 1,00, pago de outro banco. Conferir: o QR foi aceito com o e-mail técnico; a tela virou "Pago" sozinha; estoque baixou 1; o Financeiro subiu R$ 1,00; o aviso repetido não mudou nada; o estorno no Mercado Pago marcou "Devolvida".
- [ ] **Step 5:** se o e-mail técnico for recusado, desligar `MP_SALE_QR`, relatar o código do erro e propor o caminho. O QR pela chave Pix e o "Já recebi" continuam no ar.
