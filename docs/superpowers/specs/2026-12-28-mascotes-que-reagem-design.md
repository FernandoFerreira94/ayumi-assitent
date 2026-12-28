# Mascotes que reagem: desenho

28/12/2026. Prancha aprovada inteira pelo Fernando em 28/12 ("Aprovar tudo"). Prancha e fonte: `/mnt/project-files/mascotes-expressoes/` (arquivos do projeto). Continua os PRs 571 e 576.

**Pedido (Fernando):** "vamos criar mais para outros mascotes já existentes e quero mais para homem e mulher, gostei das mudanças de expressões deles, vamos adotar mais disso, fazer eles mudarem de expressão com as interações, do tempo do dia, do que estiver fazendo, ao clicar neles, cenário".

## O que muda
- Rosto próprio e gesto para os 20 mascotes que ainda usam o rosto comum.
- 8 mascotes novos: Careca, Bigode, Dreads, Black; Ondas, Flor, Pérola, Pompom. Total: 34.
- 9 expressões novas (com sono, dormindo, olhos de estrela, apaixonado, gargalhada, tontinho, orgulhoso, relaxado, curioso), além das 10 atuais, e 7 objetos (café, caderno, lupa, moeda, água, confete, cobertor).
- O mascote do Painel escolhe a expressão sozinho.

## Quem ganha
Ação em curso > toque (volta em 3 s) > madrugada (23h às 5h, dorme; um toque acorda) > como está o dia > hora. O clima continua sendo roupa por cima. O enfeite de data comemorativa continua valendo.

## Regras
- Erro, cobrança e assinatura: sério, sem objeto, sem brincadeira. Mensagem ao cliente não muda.
- Dinheiro: moeda e olhos de estrela sem mostrar valor quando o olhinho está fechado; quem não vê dinheiro não vê a reação.
- Só reage ao que é verdade ("cheio" exige atendimento e nenhum horário livre; "concluído" exige todos atendidos).
- "Reduzir movimento": troca a expressão, sem animação. Abaixo de 40 px, sem objeto.
- Bolha segue padrão no login, ícone e site.

## Caminhos
| Caminho | Ganha | Perde |
|---|---|---|
| **Receita por mascote + expressão por peças, em SVG (escolhido)** | Expressão nova vale para os 34 de uma vez; sem imagem nem biblioteca | Exige conferir os 34 quando mexer |
| Desenhar cada rosto à mão | Controle total | Mais de 600 desenhos para manter |
| Animação pronta (Lottie/3D) | Movimento mais rico | Arquivos pesados, biblioteca nova, foge do desenho atual |

## Entregas
1. Rostos, 8 novos e expressões. 2. Reações no Painel (hora, dia, toque). 3. Reações nas ações (agendar, buscar, receber, cancelar) nas telas que já mostram o mascote. As falas completas por nível de intimidade dos 28 sem voz ficam para depois, com aprovação própria.
Entra primeiro só na conta WebCode (`useGlassPreview`), depois para todos.
Sem migration: `memberships.mascot` e `mascot_bonds.mascot` são texto sem lista fechada.
