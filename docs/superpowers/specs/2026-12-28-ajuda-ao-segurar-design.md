# Segurar um botão explica a ação

**Pedido (28/12, Fernando):** ao apertar e segurar qualquer botão de ação, abre um diálogo que explica melhor o que ela faz. O toque curto continua fazendo a ação.

## Como fica

- Segurar **0,5 s** sem mexer o dedo: vibração curta e diálogo com o nome da ação, 1 a 3 frases (o que acontece, se o cliente é avisado, se dá para desfazer) e **Entendi**. Soltar o dedo não faz a ação.
- Mexer mais de 10 px (rolar, deslizar, arrastar) cancela a espera.
- Mouse: igual, segurando o botão esquerdo. Teclado: Shift+F10 ou a tecla de menu com o botão em foco.
- O diálogo abre por cima de folha aberta e, ao fechar, a folha continua como estava.

## Onde segurar já faz outra coisa

| Lugar | Regra |
|---|---|
| "Segure para excluir/cancelar" | Continua executando. Quem explica é o botão que leva até ele e o texto do diálogo em volta. Nunca abre a ajuda. |
| Horário na agenda (segurar para mover) | Continua movendo. As ações dele (Remarcar, Faltou…) explicam na folha. |
| Deslizar cliente, ordenar serviços | Mexeu, cancela a espera. Os botões revelados explicam. |
| Abas, chaves, opções, datas, horas | Não são ação: não abrem nada. |

## Caminhos considerados

1. **Um ouvinte só no app + catálogo de textos (escolhido).** O ouvinte acha o botão, lê o nome dele e procura no catálogo. Nenhuma tela muda, então não briga com as threads que estão mexendo em Ajustes, Clientes e Produtos, e um botão que muda de página leva a explicação junto.
2. Trocar cada botão por um componente com a prop de ajuda: explícito, mas mexe em mais de 240 arquivos.
3. Um "?" ao lado de cada ação: descartado, polui (regra do visual leve) e não é o pedido.

O preço do 1 é um nome que serve a duas ações ("Cancelar" fecha a folha ou cancela o horário). Nesses, o botão leva `data-ajuda="<id>"`, que vale mais que o nome.

## Garantia de "todas"

Um teste lê os nomes escritos nos botões do app e falha se algum não tiver explicação nem estiver na lista do que não é ação. Botão novo sem explicação não passa no CI.

## Fora

Página pública do cliente, login, primeiro acesso e /admin.
