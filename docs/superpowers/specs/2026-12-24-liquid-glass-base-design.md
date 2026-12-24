# Liquid Glass no app, etapa 1: chave, abas, avisos e barra de baixo

**Pedido (Fernando, 24/12):** levar ao app os componentes de vidro aprovados nas pranchas, em etapas, ligados primeiro só na conta admin da WebCode. O visual de hoje continua igual para todos os outros.

## Decidido por ele
- Caminho em etapas, com chave por conta. Etapa 1: abas, avisos e barra de baixo.
- **Abas** (grupo 16): em todas (Planos, Pagamentos, Financeiro, Dia e Semana), mesmas cores, mesmo formato, a pílula roxa vira gota e corre até a aba.
- **Avisos** (grupo 16): todos, com a Bolha, textos e tempos de hoje; Desfazer maior; vários viram pilha que abre em lista e só fecha em "Mostrar menos" ou no x. Tela parada, sem ondulação.
- **Barra de baixo** (grupo 6, opção 2): peça inteira de vidro, agenda borrada por trás, marca lilás desliza como hoje, + separado no canto direito.

## Fora desta etapa
Tooltip (também aprovado no grupo 16, vai com o Painel), demais grupos, Produtos, histórico do cliente e outras listas de abas, site e `/admin`.

## Como fica
- **Chave:** decidida no servidor. Sem configuração, vale só para quem está em `ADMIN_USER_IDS`. `LIQUID_GLASS=off` no Railway desliga para todos; `LIQUID_GLASS=all` abre para todos. Sem migration.
- **Quem não tem a chave** recebe o mesmo HTML e as mesmas classes de hoje e não baixa o motor de vidro.
- **Enquanto o motor não está pronto** (até cerca de 10 s na primeira vez), sem WebGL2 ou com movimento reduzido, aparece o visual de hoje. Nunca uma peça transparente ilegível.
- **Contraste e transparência reduzida** no sistema: a barra fica opaca, como hoje.

## Caminhos considerados
1. **Peças do motor sobre as abas e a barra de hoje; avisos com o componente da biblioteca (escolhido).** Mantém links, papéis de acessibilidade e testes. Só os avisos precisam dos pacotes `@ui-sdk/core` e `@ui-sdk/react`.
2. Trocar tudo pelos componentes prontos da biblioteca. As abas virariam grupo de rádio e a barra perderia os links; mais risco, mesmo visual.
3. Só CSS, sem motor. Leve, mas não é o que foi aprovado.

## Biblioteca e pacotes
- Os arquivos vêm do PR 202 do `webcode-design`, commit `a9436d8`, sem precisar juntá-lo. A versão da `main` de lá congela a tela em até 10 s na primeira abertura.
- São os arquivos MIT do Liquid Glass UI; a `LICENSE` vai junto (este repositório é público).
- `@ui-sdk/core` e `@ui-sdk/react` fixos em `0.1.0-beta.13` (Apache-2.0), a versão com que o componente foi feito. **Depende do OK do Fernando.** Sem o OK, abas e barra seguem e os avisos ficam como hoje.

## Riscos
- iPhone de verdade não testado. A barra redesenha o vidro quando a agenda rola: conferir fluidez e bateria no aparelho antes de abrir para mais gente.
- Um pacote beta pode mudar; por isso versão exata e uso só no pedaço dos avisos.

## Pronto quando
Conta admin vê as três peças em vidro; conta comum não muda (sem download do motor); testes atuais passam sem alteração; o Fernando aprova no iPhone dele.
