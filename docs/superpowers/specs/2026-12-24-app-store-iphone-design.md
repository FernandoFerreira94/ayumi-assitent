# App Store no site e na entrada: desenho

Data: 24/12/2026. Aprovado pelo Fernando na thread em 24/12, com a prancha `prancha-app-store.html`.

## Por que
O app do iPhone (`https://apps.apple.com/br/app/id6851317208`) está a caminho da loja. Quem usa iPhone deve chegar a ele do mesmo jeito que o Android já chega à Play Store. O app ainda não foi aprovado: em 24/12 o endereço responde 404.

## Caminhos
- **A (escolhido):** a tela "Baixe o Bubbly" que o Android já tem passa a servir também ao iPhone, com o selo da Apple e "Continuar pelo navegador".
- **B:** levar os botões do site direto à App Store. Rejeitado: tira a escolha que o Fernando pediu.
- **C:** a faixa nativa da Apple no Safari. Rejeitada: não pergunta nada e não aparece no Instagram.

## O que muda (com a chave ligada)
1. **iPhone, na entrada:** tela "Baixe o Bubbly" antes do formulário. Não aparece no app da loja, no app aberto pelo ícone, em convite de equipe nem em endereço com `error`, `confirmado` ou `esqueci`. "Continuar pelo navegador" vale por aba.
2. **Fim da entrada:** iPhone mostra o selo da Apple; computador mostra os dois; Android só o do Google. No iPhone sai o botão "Como instalar o app no celular".
3. **Rodapé do site:** App Store ao lado do Google Play nas 13 páginas.
4. **Dentro do sistema, no navegador:** onde se ensinava "Adicionar à Tela de Início" no iPhone aparece o selo.
5. **Guia do suporte:** ensina a baixar pela App Store.

## A chave
Um só valor, `live`, em `src/features/install/app-store.json`, lido pelo app e pelo gerador do site. Está `false`: nada muda para ninguém. Para ligar, depois que o endereço da loja abrir: `live: true`, `pnpm site:paginas`, testes e um PR pequeno.
Escolhi arquivo no código, e não variável no Railway, porque o rodapé é HTML estático e os dois precisam ligar juntos.

## Regras
- Selo: arte oficial pt-BR da Apple, sem edição, mínimo de 40 px de altura; vem antes do Google Play e com a mesma altura visível.
- Links do cliente final (`/s/`, `/p/`, `/c/`, `/mapa/`) e `/convite/` não mudam. Android não muda.
- iPad recente se apresenta como Mac: não vê a pergunta, vê os dois selos no fim da entrada.
- Sem dependência, migration ou mudança em `mobile/`.
