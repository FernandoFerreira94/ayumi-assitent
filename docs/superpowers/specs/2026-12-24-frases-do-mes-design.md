# Frases do mês: uma IA só para os avisos de todos os estabelecimentos

Pedido do Fernando (24/12/2026): "Não precisa ser uma IA para cada estúdio, apenas um disparo de um único local, buscando no começo do mês ou as datas comemorativas do mês. E deixa salvo para repartir para todo mundo. [...] Sendo uma só, pega, busca e compartilha."

## Hoje

Os avisos do dia (`features/owner-notices`) sorteiam frases fixas do código. O roteiro da semana e a mensagem de data comemorativa chamam a IA **uma vez por estabelecimento** quando o worker tem a chave. Em produção o worker não tem, então tudo sai fixo.

## Como fica

1. **Gerar.** A partir do dia 20, o worker gera uma vez as frases do mês seguinte. Antes do dia 20, gera as do mês atual só se faltarem. Falhou: tenta no dia seguinte.
2. **Salvar.** Uma linha por mês em `platform_notice_months`, sem estabelecimento, lida só pelo servidor.
3. **Aprovar.** O Fernando recebe um aviso e revisa em Admin > Frases do mês: edita, remove, gera de novo (até 3 gerações por mês) e aprova. Lembrete 2 dias antes de o mês virar, se ainda não aprovou.
4. **Sortear.** O worker carrega o mês aprovado uma vez por rodada e sorteia uma frase por estabelecimento, sem repetir as mais recentes dele.
5. **Completar.** Quantidade, horários, nome, clima e aniversário continuam vindo do código. A IA não recebe dado de nenhum estabelecimento.
6. **Reserva.** Sem mês aprovado, ou com um grupo de frases incompleto, valem as frases fixas de hoje. Nenhum aviso deixa de sair.

## Grupos de frases

| Grupo | Quantas pedir | Mínimo para usar | Onde entra |
| --- | --- | --- | --- |
| `hello.manha` | 6 | 3 | título do resumo da manhã, com `{nome}` |
| `hello.noite` | 6 | 3 | título do fim do expediente a partir das 18h, com `{nome}` |
| `opener` | 12 | 6 | dia com clientes |
| `empty` | 8 | 4 | agenda livre |
| `dayEnd` | 10 | 5 | fim do expediente |
| `dayEndLate` | 6 | 3 | expediente que passou das 19h |
| `weekOpener`, `weekTip` | 5 cada | 2 | roteiro da semana |
| `greetings[data]` | 3 por data | 1 | mensagem para as clientes, com `{salao}` |

Só entram em `greetings` as datas do mês com `greet` (feriados nacionais e comemorativas, como o Dia das Mães). O aviso sai na véspera, então o de 31/12 usa as frases de janeiro.

## Regras conferidas no código

Cada frase, da IA ou editada: até 110 caracteres (mensagem à cliente: 320); sem número, dinheiro, link, travessão ou "Bolha"; só os marcadores do grupo; sem repetida. A da IA que falha é descartada; a editada volta com o motivo. `hello.manha` começa com "Bom dia" e `hello.noite` com "Boa noite".

## Só "Bom dia" e "Boa noite"

Decisão do Fernando (24/12/2026): nos avisos do dia não existe "Boa tarde".

- O resumo da manhã sempre diz "Bom dia" e só sai antes do meio-dia. Continua saindo 2 h antes da primeira cliente, mas nunca depois das 11h: quem só atende à tarde recebe às 11h.
- Agenda livre: 1 h antes de abrir, no mínimo às 7h e no máximo às 11h.
- Quem liga os avisos depois do meio-dia recebe o primeiro bom dia no dia seguinte.
- Fim do expediente a partir das 18h: título com "Boa noite". Antes das 18h: continua "Fim do expediente ✨".

## Fora desta entrega

Frase por profissão, por região ou por estabelecimento; ligar e desligar por estabelecimento.

## Custo e chave

Uma chamada por mês, igual para 10 ou 1.000 estabelecimentos. As chamadas por estabelecimento saem do código **antes** de a chave entrar no worker.
