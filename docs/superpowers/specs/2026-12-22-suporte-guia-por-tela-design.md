# Guia por tela para a IA de suporte: desenho

## Por quê

Na conversa de 22/12 a IA não soube mandar um link nem explicar o cadastro. O link foi corrigido no PR 492. O problema maior continua: ela conhece 25 textos curtos, achados por palavra, e o app tem 30 telas. Quando a busca não acha, a conversa vai para a equipe.

## Objetivo

A IA responde certo, com passo a passo e link direto, sobre qualquer tela ou função que está no ar. Só passa para a equipe o que precisa de gente: dinheiro, cancelamento, bug, reclamação ou pedido de pessoa.

## Caminhos avaliados

1. **Guia por tela (escolhido em 22/12).** Uma ficha por função, no código. A IA vê o índice e abre a ficha pelo nome. Teste acusa tela sem ficha. Custa escrever cerca de 55 fichas.
2. **Mais textos na tabela atual.** Rápido, mas mantém a busca por palavra e cada correção pede migration.
3. **Tudo nas instruções.** Sem busca, mas aumenta cada mensagem e mistura assuntos.

## Como fica

- **Ficha:** o que faz, passo a passo, link direto, para quem é (todos ou só dono), em qual plano, dúvidas comuns e o que não faz.
- **Índice:** uma linha por ficha nas instruções, na parte em cache.
- **`abrir_ficha`** substitui `buscar_ajuda`. A IA escolhe pelo índice; não há busca por palavra.
- **Quem lê:** dono e número não reconhecido leem tudo. Profissional da equipe recebe `so_dono` nas fichas do dono.
- **Links:** os endereços das fichas entram na lista permitida de `withLinks`.
- **Fonte da verdade:** cada ficha aponta a ficha técnica de `docs/modulos`. O texto é conferido na tela, não só na ficha técnica.

## Regras do texto

- Português simples, nomes de botão iguais aos da tela, no máximo 7 passos.
- Sem preço (`R$`), sem nome de pessoa, sem "Bolha", sem segredo ou detalhe interno (tabela, job, fornecedor, chave).
- Só o que está no ar. Função sem tela ou desligada não ganha ficha.

## Garantias

- Teste falha se tela do app ou item da busca interna ficar sem ficha, se o link apontar para tela que não existe ou se o texto quebrar as regras.
- O teste não percebe texto desatualizado quando uma tela existente muda. Para isso, `docs/modulos/README.md` manda conferir a ficha ao mexer na tela.
- A bateria com o modelo real precisa passar antes de juntar: 90% no total e 100% nos grupos críticos. Precisa de `ANTHROPIC_API_KEY`.

## Fora deste trabalho

- Mostrar o guia dentro do app ou no site.
- Editar fichas pelo Admin.
- Preços dos planos, enquanto estiverem pendentes.
- Apagar a tabela `support_articles`: fica sem uso e sai em outra migration, com OK próprio.
- IA de vendas (chave de suporte desligada): continua com `knowledge.ts`.

## Volta atrás

Sem mudança de banco. Reverter o PR traz de volta a busca nos 25 textos.
