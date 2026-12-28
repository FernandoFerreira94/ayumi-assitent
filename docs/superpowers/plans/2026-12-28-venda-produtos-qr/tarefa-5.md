# Tarefa 5: Telas de venda

**Files:**
- Create em `src/features/sales/ui/`: `SellSheet.tsx`, `SaleQrView.tsx`, `SalesTab.tsx`, `SaleDetailSheet.tsx`
- Modify: `src/features/products/ui/{ProductsPage,ProductsTable,ProductSheet}.tsx`, `src/app/(app)/produtos/page.tsx`, `src/components/nav/{MaisAcoes,SideNav}.tsx`, `src/features/appointments/AppointmentCard.tsx`, `src/features/search/catalog.ts`, `src/features/suporte-ia/guia/servicos.ts`
- Test: `tests/e2e/vendas.spec.ts`, `tests/e2e/largura.spec.ts`

**Interfaces:**
- Consumes: actions das tarefas 2 e 3.
- Produces: `<SellSheet open onClose initial={{ productId?, appointmentId? }} />`; `/produtos?aba=vendas&venda=<id>` abre o detalhe; `/produtos?vender=1` abre a venda.

Telas e textos seguem a prancha (`/mnt/project-files/produtos-venda-qr/fonte/main.tsx`), com `ui/Gaveta`, `Conferencia` e `Icon`. A prancha só tem celular: no tablet e no desktop a folha é a mesma gaveta que `StockMoveSheet` já usa, e Vendas vira tabela como `ProductsTable`.

**Folha "Vender ou cobrar", uma tela só:** De quem (escolhido + "Trocar"), Produtos, O que cobrar agora (três blocos com valor, só quando falta e há produto), Como (QR Code, Dinheiro, Cartão, Pix), Total e "Conferir". Cliente da venda avulsa e desconto ficam atrás de "Mais opções", fechado. Depois: conferir, QR ou pago.

A lista de produtos mostra os 6 mais vendidos no mês e "Ver todos", que abre a busca.

- [ ] **Step 1: e2e** em 390, 820 e 1440 px, com o banco de teste:
  - avulsa em dinheiro: o resumo mostra "Pomada: de 20 para 18 un."; voltar não grava nada; confirmar mostra "Venda registrada", 18 un., "Vendido no mês" R$ 90,00;
  - toque duplo em confirmar: uma linha em Vendas;
  - chave Pix: QR visível, texto "O Bubbly não vê esse Pix", estoque igual; "Já caiu na conta" pede confirmação e então baixa;
  - fechar com QR aberto: a faixa "QR Code aguardando" reabre a mesma venda;
  - Painel, +, "Vender ou cobrar": o atendimento de agora vem escolhido com "Falta R$ 60,00"; Conferir sem produto cobra só isso;
  - dois atendimentos ao mesmo tempo: nenhum vem escolhido;
  - separado: "Só produtos" mostra "Fica para depois: Corte, R$ 60,00"; pago, aparece "Ainda falta R$ 60,00"; "Cobrar R$ 60,00 agora" passa pelo resumo e quita;
  - a folha com um produto cabe em 402 x 800 px sem rolar até "Como";
  - com um QR aberto, a folha oferece reabrir no topo;
  - pelo cartão do atendimento: horário já escolhido e "Tudo junto" marcado;
  - cancelar venda paga: resumo vermelho, identidade, estoque volta a 20;
  - conta em leitura: sem o botão Vender;
  - sem rolagem lateral e sem valor cortado em 365 px com "R$ 12.345,67".
- [ ] **Step 2:** rodar `pnpm test:e2e tests/e2e/vendas.spec.ts --trace off`. Esperado: FAIL.
- [ ] **Step 3: `SellSheet`.** `requestKey` nasce ao abrir a folha e só troca depois de uma venda concluída. O resumo vem de `previewSaleAction`, nunca de conta no navegador. Botões do resumo dizem o que fazem: "Gerar QR Code de R$ 90,00", "Registrar venda de R$ 90,00". Em `SALE_CHANGED`, recarregar o resumo e destacar o total. Produto só de uso no salão não aparece.
- [ ] **Step 4: `SaleQrView`.** QR com fundo branco e no mínimo 220 px, copia e cola, contagem até vencer e `aria-live` no estado. Pergunta a cada 5 s só com a aba visível e para ao sair de `awaiting`. Vencido oferece "Gerar outro QR Code", que cria uma venda nova com os mesmos itens e outra `requestKey`. "Cancelar cobrança" passa pela `Conferencia`. Erro ao gerar mostra "Tentar de novo" na mesma venda.
- [ ] **Step 5: Vendas e números.** Selos: Aguardando, Pago, Conferir, Cancelada, Vencida, Devolvida. `review` mostra as duas escolhas, cada uma com resumo. `refunded` com estoque baixado mostra "O produto voltou". Trocar os R$ 0 fixos pelos valores de `salesTotals`; sem `finance.salon`, esconder "Lucro bruto". Com `missingCost > 0`, "Lucro sem contar o custo de N produtos".
- [ ] **Step 6: entradas.** Botão "Vender" em Produtos e por produto (revenda e os dois), "Vender ou cobrar" como primeira ação do menu + (`MaisAcoes`, carregando `sellOptionsAction` com o mesmo aviso de demora do bloqueio) e botão na `SideNav`, ação no cartão do atendimento, busca e guia do suporte.
- [ ] **Step 7:** rodar o e2e novo, `produtos.spec.ts` e `largura.spec.ts`. Esperado: PASS. Abrir uma captura por tamanho e comparar com a prancha. Commit `feat(vendas): telas de vender, QR e aba Vendas`.
