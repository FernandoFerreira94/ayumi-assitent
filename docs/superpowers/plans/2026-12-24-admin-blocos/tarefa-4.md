# Tarefa 4: Recebimento, Avisos, Frases, Respostas, Feedback e Segurança

**Files:** Modify as seis `page.tsx`, `features/admin/ui/{ReceiverPanel,MonthPhrasesPanel,styles}`. Test: `tests/unit/month-phrases-panel.test.tsx`.

**Consome:** tudo da tarefa 1.

- [ ] Recebimento: título fixo "Conta do Mercado Pago", situação no cabeçalho, nome da conta na primeira linha; "Trocar de conta" separado.
- [ ] Avisos: "No ar", "Novo aviso", "Encerrados". No celular "No ar" vem primeiro; em `lg`, Novo aviso à esquerda. Aviso importante mantém ícone, cor e texto "Importante".
- [ ] Frases: "Situação do mês" (situação no cabeçalho) e "Frases por grupo" com os `<details>` como linhas, sem duas colunas. Troca de mês e botão fixo "Aprovar o mês" ficam.
- [ ] Respostas: "Resumo", "Para analisar" (`!g.label`) e "Já analisadas" (`g.label`; some se vazia). Sem pendentes: "Nenhuma resposta para analisar."
- [ ] Feedback: "Resumo" e "Respostas" (contagem no cabeçalho).
- [ ] Segurança: "Aparelhos conectados" e "Últimos acessos"; tabela mantida, só em `md`; no celular, linhas com ação, data e IP.
- [ ] Apagar `adminCard`; `grep -rn adminCard src` vazio. Testes passam; commit.
