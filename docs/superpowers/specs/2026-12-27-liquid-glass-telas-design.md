# Liquid Glass em Pagamentos, Mensagens, Ajustes, Financeiro e Equipe

Data: 27/12/2026. Pedido do Fernando (prints IMG_3898, 3899, 3900).

## Intenção
As telas já têm o vidro em partes; o resto parece outro app. Só visual: nenhuma regra, dado ou rota muda.

## O que muda
1. Pagamentos, "Como receber o sinal": as duas opções viram as linhas de "Como você recebe" do Agendamento online
   (ícone, nome, selo "Em uso", botão Conectar/Usar/Cadastrar). A linha vira um componente único usado nas duas telas.
2. Mensagens (Aniversário, Saldo do pacote, Leitura das respostas) e Ajustes: blocos lado a lado, como os de
   "Lembretes". Ação e texto longo abrem em folha; o bloco mostra nome e estado.
3. Financeiro, Despesas | Equipe: a gota só funciona com `role="tab"` nas opções (o motor procura por ele).
   Sem isso o trilho não segura, não arrasta e parece uma pílula chapada. Vale também para Salão | Equipe.
4. Equipe, "a barra": leitura adotada = as barras de andamento de cada profissional (Equipe e Financeiro > Equipe)
   passam a usar o `Tubo` (líquido de vidro).

## Fora
Levantamento de ações e ficha da Equipe (outro tópico). Nada de migration ou dependência.

## Restrições
Tudo atrás da chave do vidro (`useGlass`), menos o item 1, que copia uma tela que vale para todos.
iPhone primeiro; 3 tamanhos; ids `#ajuste-*` e nomes acessíveis mantidos.

## Caminhos considerados
- **Reusar as peças que existem** (`bloco-chave`, `.ao-meio`, `Tubo`, `TabsLens`): escolhido. Zero peça nova.
- Trazer componentes do `webcode-design` 1.57: visual mais novo, mas duplica o motor e aumenta o bundle.
- Só trocar classes CSS para `glass`: mais rápido, mas não é o componente que o Fernando pediu.
