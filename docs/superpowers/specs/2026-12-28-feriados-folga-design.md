# Feriados como folga

Pedido do Fernando em 28/12/2026. **Aguarda aprovação.** Prancha: `/mnt/project-files/feriados-folga/prancha-feriados.html`.

## Por quê
Hoje o Bubbly conhece os feriados, mas só os cita nos avisos e no horário fixo. O dia continua aberto: o cliente marca pelo link no Natal. A profissional quer o contrário: feriado é folga, a menos que ela abra.

## Objetivo
- Opção "Folga nos feriados", **ligada por padrão** para todas as contas, novas e atuais: nacionais, do estado e da cidade.
- Sete dias antes, aviso no celular e no sino: manter a folga ou abrir para atendimento.

## Como funciona
- **Primeiro acesso, "Quando você atende?":** linha marcada "Folga nos feriados", abaixo da pausa do almoço.
- **Ajustes › Expediente:** cartão com o interruptor, a cidade usada e os próximos 4 feriados, cada um Folga ou Aberto (toque troca). "Ver o ano todo" mostra os 12 meses. Sem cidade: "Informe o endereço para incluir os feriados do estado e da cidade", com link.
- **No feriado de folga** ninguém marca: link, vagas, lista de espera, Agenda automática, horário fixo e a própria agenda, que mostra a faixa "Natal · dia todo". Tocar na faixa oferece "Abrir para atendimento".
- **Quem já estava marcado** continua. Ninguém é cancelado nem avisado; a tela e o aviso dizem quantos são.
- **Aviso:** entre 10h e 20h, do 7º dia antes até a véspera, uma vez por feriado. Só se o dia da semana tem expediente e o feriado ainda está como folga. Toque abre "Manter folga" / "Abrir para atendimento". Sem resposta continua folga, e o sino guarda o aviso até a resposta ou o dia.
- **Abrir** devolve as vagas na hora e libera o horário fixo para marcar na rodada seguinte.
- **Desligar a opção** abre todos os feriados futuros. Religar volta tudo a folga, menos os que ela já tinha aberto.
- **Equipe:** o feriado vale para o estabelecimento. Dona e gerente decidem e recebem o aviso.
- **Mudou o endereço:** os feriados do estado e da cidade são refeitos.

## Quais dias
- Nacionais por lei, incluindo Sexta-feira Santa. Estaduais pela UF. Municipais pela cidade.
- **Carnaval, Corpus Christi e Quarta de Cinzas são ponto facultativo:** só viram folga onde a lista traz como feriado da cidade ou do estado (Corpus Christi em São Paulo, Carnaval no Rio).
- A cidade é a do **endereço do estabelecimento**; sem ele, a da localização do celular (que muda em viagem).

## De onde vêm os municipais
Lista aberta [joaopbini/feriados-brasil](https://github.com/joaopbini/feriados-brasil), licença MIT, embutida no código. Medido em 28/12/2026 sobre os arquivos de 2024 a 2026:
- 3.828 dos 5.570 municípios têm feriado próprio; todas as capitais, menos Brasília (coberta pela lista do DF).
- Cerca de 8 em cada 10 linhas não têm nome: aparecem como "Feriado municipal".
- É compilada de fontes públicas, sem garantia oficial. O teto legal é de quatro religiosos (Lei 9.093/1995) e as cidades mudam a lei sem aviso central.

| Fonte | Custo | Limite |
|---|---|---|
| **Lista aberta no código (escolhida)** | R$ 0, sem chamada externa | atualizar 1 vez por ano (dezembro); 1.742 cidades sem dado |
| Feriados API, plano pago | R$ 59/mês, 2.000 consultas | diz cobrir os 5.571; dependência externa. Do mesmo autor da lista |
| Feriados API, plano grátis | R$ 0 | só capitais |

Falta um dia: ela usa "Bloquear agenda › Dia todo". Feriado errado: ela toca em Aberto. Se a falta de cidades gerar reclamação, trocar pela API mexe só na origem dos dados.

## Como fica guardado
| Caminho | Ganha | Perde |
|---|---|---|
| **Linha em `blocks` por feriado (escolhido)** | todas as telas e travas já leem `blocks`; "aberto" reusa `converted_at` | precisa manter as linhas em dia (rotina diária) |
| Calcular a cada leitura + tabela de exceções | nada a sincronizar | mexe em toda leitura de agenda; uma esquecida deixa marcar no feriado |
| Desligar o dia no expediente | simples | expediente é por dia da semana, não por data |

## Fora do escopo
Folga diferente por profissional, meio período, feriado próprio que se repete todo ano, avisar clientes, botões dentro da notificação (o iPhone não oferece).

## Riscos
- Contas atuais passam a ter folga em feriado sem ter pedido. O aviso e a faixa na agenda explicam; abrir é um toque.
- Estreia perto do Ano Novo: o aviso de 01/01 sai com menos de 7 dias.
