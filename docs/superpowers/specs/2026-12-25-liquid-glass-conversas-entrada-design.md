# Liquid Glass em conversas, entrada e Assinantes (etapa 5, app)

**Por quê:** pranchas aprovadas (grupos 2, 5, 8 e 11). Só para a conta com a chave; sem ela, tudo igual.

## O que muda
1. **Conversa com o cliente e chamado do suporte:** anexos, texto e Enviar numa peça só, presa embaixo. As mensagens passam por trás; o Enviar acende quando há o que enviar.
2. **Entrar, criar conta e primeiro nome:** campos em vidro, com o contorno do foco na peça inteira.
3. **"Lembrar meu e-mail":** caixinha da biblioteca, com o mesmo `name` no formulário.
4. **Assinantes (admin):** 10 por página, só com mais de 20 na lista.

## Tela sem conta
A chave é da conta, e no login ainda não há conta. O app marca o aparelho com o cookie `bubbly-vidro` quando a conta com a chave usa o sistema, e apaga quando entra uma conta sem ela. O cookie só escolhe o visual: não dá acesso a nada.

## Caminhos
- **Campo dentro da rolagem, `sticky` embaixo (escolhido):** a conversa passa por trás sem calcular altura.
- Campo flutuando por cima com espaço reservado: teria de medir o campo a cada linha e a cada teclado.

## Fica para depois
Site: página parada, sem conta e sem React; vai num PR próprio.
