# Link de agendamento: escolher o profissional

**Por quê:** no plano Empresa o link `/s/<nome>` agenda tudo na agenda do primeiro profissional ativo. Sem a escolha, o link não serve para uma equipe.

## O que o cliente vê
- Depois do serviço, na tela do dia e horário, um cartão "Com quem?" com "Sem preferência" (já marcado) e quem faz aquele serviço. Preço no botão só quando muda de um para outro.
- Só um profissional faz o serviço: sem pergunta, só o nome no resumo. Estabelecimento de uma pessoa: nada muda.
- Resumo, confirmação e "Seu próximo horário" mostram com quem é.

## Regras
- Quem aparece: ativo e que faz o serviço (`whoDoes`, a mesma regra do agendar do app). Serviço que ninguém faz sai do link.
- Preço, tempo e sinal são os do profissional (`effectiveFor`).
- "Sem preferência": o servidor já diz quem fica com cada horário (menos atendimentos no dia; empate, a ordem da equipe). O cliente vê nome e preço antes de confirmar.
- O servidor confere tudo de novo ao gravar. Pedido sem profissional (página aberta antes da publicação) recebe um pela mesma regra.
- Quem aluga e recebe no próprio Pix não cobra pelo Mercado Pago do estabelecimento: o serviço dele fica "no atendimento", ou WhatsApp se pede sinal.
- Remarcar e trocar serviço já respeitam o profissional do horário.

## Fora
Lista de espera por profissional, chave para esconder alguém do link, foto. Sem migration.

## Caminhos considerados
1. **Escolha na tela do horário (escolhido):** nenhum passo a mais para quem não tem preferência.
2. Passo próprio "Com quem?": mais um toque para todos.
3. Um link por profissional: não resolve quem não tem preferência.
