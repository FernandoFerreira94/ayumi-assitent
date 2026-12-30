# Widget: linha do dia e contagem

**Pedido (29/12):** 3 estilos de widget. **Escolhido (30/12):** linha do dia no médio, foco no próximo no pequeno.

**Para quê:** responder de relance a duas perguntas: quem é o próximo e onde dá para encaixar alguém.

## O que a pessoa vê (iPhone)
- **Pequeno:** hora grande, barra que enche na última hora antes do atendimento (ou durante ele), cliente e "em 25 minutos". Fora da última hora, "Faltam 4 hoje".
- **Médio:** cliente e serviço em cima, botão + (abre o app em Agendar) e o dia em uma barra: atendidos apagados, próximos em roxo, livres com contorno verde, risco rosa no agora, horas embaixo.
- **Grande:** o mesmo topo e a barra, mais os 3 seguintes e o rodapé de amanhã.
- "Agenda livre", "Tudo atendido" e "Entre para ver" continuam como estão.

## Regras
- Livre = expediente sem atendimentos (com o tempo de limpeza), bloqueios e pausa; a mesma conta da Siri. O que já passou não aparece como livre.
- Conta com mais de um profissional ativo, sem um escolhido no login: somar agendas não diz quem está livre. Sem barra, fica a lista de antes. O mesmo sem expediente no dia.
- Atendimento fora do expediente estica a barra.
- "Visto às 13h10" ganha da contagem: agenda velha não promete minutos.
- A contagem anda sozinha a partir do iOS 18; antes disso, "Próximo".
- O servidor só acrescenta campo; o widget do Android de hoje ignora.

**Fora (não pedido na escolha):** tela bloqueada, "Falta confirmar", Dynamic Island, concluir pelo widget, valores em R$, linha do dia no Android.

## Abordagens
1. **Servidor manda expediente e livres; o iPhone desenha e recorta pelo relógio. Escolhida:** funciona sem internet e usa a conta que já existe.
2. **iPhone calcula os livres:** repetiria em Swift as regras de pausa, bloqueio e limpeza.
3. **Servidor manda a imagem pronta:** não acompanha o relógio nem o tema.
