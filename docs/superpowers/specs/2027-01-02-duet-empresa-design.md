# Dinâmica do Duet no plano Empresa · Desenho

Pedido do dono (02/01/2027): só a conta principal conversa com a Bubbly; o que o código já entrega pode ir para as telas da equipe, respeitando a privacidade do estabelecimento. No mesmo dia escolheu **"Novidades e perguntas prontas"** para a equipe. Situação: **aguarda aprovação**; nada implementado.

Depende de `2027-01-02-dinamica-duet-design.md`. Liberação segue a chave `DUET`.

## Objetivo
Todos ganham a casca e os cartões que resolvem o dia. Escrever para a Bubbly (único passo que pode gastar IA) fica com a conta principal.

Não pode acontecer: alguém da equipe ver agenda, ganho ou dinheiro que já não vê hoje; mensagem escrita pela equipe chegar à IA; a tela esconder algo que o servidor ainda entrega.

## Caminhos considerados
| Caminho | Troca |
|---|---|
| **Novidades e perguntas prontas (escolhido)** | resolve o dia sem custo de IA; a equipe não pede nada por escrito |
| Só a casca, sem a aba | mais simples; a equipe perde os cartões |
| Conversa completa para todos | mais rica; custo cresce com o número de pessoas, e a resposta escrita amplia o risco de vazar dado |

## O que cada papel recebe
| | Conta principal | Gerente | Recepção | Profissional |
|---|---|---|---|---|
| Primeira aba | Conversa | Novidades | Novidades | Novidades |
| Campo | escreve à Bubbly | busca do app | busca do app | busca do app |
| Cartões | todos | todos | todos | só a própria agenda |
| Dinheiro em resposta | do estabelecimento | nenhum total | nenhum total | só o próprio |
| Círculo da direita | Financeiro | não tem | Meu caixa | não tem |

O valor de um atendimento continua visível para gerente e recepção, que registram o pagamento. Clientes do estabelecimento seguem visíveis para o profissional, como hoje.

Perguntas prontas:
- Gerente: Como está o dia? · Quem não confirmou? · Horários livres · O que está pendente?
- Recepção: Quem é o próximo? · Quem não confirmou? · Horários livres · O que está pendente?
- Profissional: Como está meu dia? · Quem é o próximo? · Meus horários livres · Quanto entrou hoje?

## Regras
1. **Trava no servidor.** A ação que recebe texto recusa quem não é a conta principal. A equipe usa outra entrada, que aceita só o código de uma pergunta da lista do próprio papel e nunca chama a IA.
2. **Um recorte só.** As respostas continuam passando por `ownAgendaId`, `can` e `canOpenPath`. Nenhuma regra nova de privacidade.
3. **Com quem é.** Para quem vê mais de uma agenda, cartão e lista mostram o profissional ("Escova · com Júlia").
4. **Conta principal com equipe.** "Com a Júlia" no texto escolhe a agenda; sem nome e com mais de um profissional que faz o serviço, a Bubbly pergunta com quem, com botões.
5. **Gravar é toque**, com as mesmas travas das folhas.
6. A conversa fica no aparelho de quem escreveu e é separada por conta; ninguém da equipe a recebe.

## Achados no caminho, a corrigir junto
- O topo e o menu mostram o nome da conta principal para toda a equipe (`components/nav/menu-data.ts`, `ownerName`). Cada pessoa deve ver o próprio nome.
- A busca lista ajustes que o papel não abre (ex.: taxa da maquininha para o profissional). Deve filtrar por `canOpenPath`.

## Não entra
Histórico da conversa no servidor, mensagens entre a equipe, permissão por pessoa, migration.

## Prova
Testes por papel: texto recusado no servidor; pergunta fora da lista recusada; IA nunca chamada pela equipe; profissional sem dado de colega em cartão, resposta e busca; gerente e recepção sem total de dinheiro. Telas conferidas nos quatro papéis.
