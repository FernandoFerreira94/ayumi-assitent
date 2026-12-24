# Bloquear o dia todo e vários dias

Fernando escolheu a opção A (calendário) em 23/12/2026. Prancha: `Projetos/bubbly/prancha-bloquear-dias.html`.

## Por quê
Hoje só dá para bloquear um pedaço de um dia. Férias e viagem exigem um bloqueio por dia, com início e fim.

## Objetivo
Bloquear de 1 a 90 dias de uma vez, tocando no primeiro e no último dia.

## Fora do escopo
Bloqueio que se repete, editar período (remove e cria de novo), avisar ou cancelar clientes sozinho, mostrar bloqueio no mês e no ano, enviar bloqueio ao Google.

## Folha "Bloquear agenda"
- Três modos: **Horário** (abre nele, igual a hoje) · **Dia todo** · **Vários dias**.
- **Dia todo:** campo Dia de hoje (Hoje, Amanhã, Outro dia) e motivo. Botão "Bloquear o dia todo".
- **Vários dias:** um calendário. 1º toque = primeiro dia; 2º = último. Tocar antes do primeiro, ou com o período já completo, recomeça. Dias passados ficam desligados.
- Resumo: "10 dias bloqueados" e "De ter, 05/01 a qui, 14/01. Volta na sex, 15/01." A volta pula os dias em que o salão não abre. Botão "Bloquear 10 dias", desligado até haver primeiro e último dia.
- Com equipe, "Bloquear para" continua no topo e vale nos três modos. Profissional logada bloqueia só a própria agenda.

## Já tem cliente marcado
- **Horário:** recusa, como hoje.
- **Dia todo e Vários dias:** mostra "3 clientes marcados nesses dias", até 5 nomes com dia, hora e serviço, e "e mais N". Botões "Bloquear e resolver depois" e "Voltar".
- Contam só os que ainda vão acontecer: aguardando confirmação, confirmado ou pediu para remarcar, com fim depois de agora.
- Ninguém é cancelado nem avisado. O lembrete sai normal.
- Quem já estava marcado pode trocar serviço ou mudar a duração sem mudar o início. Mudar para outro horário dentro do período é recusado.

## Na agenda
- Faixa no topo de cada dia: "Viagem · dia todo" e "De 05/01 a 14/01 (10 dias)". Sem motivo: "Bloqueado · dia todo". Bloqueio de uma pessoa, em "Todas", leva o nome dela.
- A grade de horas não estica e os atendimentos seguem visíveis e na largura normal.
- Tocar abre a folha com o período, quantos clientes ainda estão marcados e "Remover os 10 dias" (ou "Remover o dia"). Remove o período inteiro, com Desfazer, que devolve o bloqueio à mesma pessoa.

## O que já funciona sozinho
Vagas, link do cliente, lista de espera e horário fixo usam a mesma leitura de bloqueios por sobreposição. O cliente não vê o motivo.

## Como fica guardado
**Um registro por período**, na tabela `blocks` que já existe: de 00:00 do primeiro dia a 00:00 do dia seguinte ao último. Sem migration.

| Caminho | Ganha | Perde |
|---|---|---|
| **Um registro (escolhido)** | remove e desfaz de uma vez; consultas atuais já servem | a tela do dia precisa recortar o período |
| Um registro por dia, com grupo | tela do dia sem recorte | migration, até 90 linhas, remover em lote |
| Coluna "dia todo" | explícito | migration para algo que as horas já dizem |

## Problemas de hoje que este trabalho corrige
- Bloqueio que passa da meia-noite aparece com altura errada na linha do dia.
- Desfazer a remoção do bloqueio de uma profissional o devolve para o salão todo.
- O calendário do iPhone deixa de fora um bloqueio longo que começou antes da janela de 30 dias.
