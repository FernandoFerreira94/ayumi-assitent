# Site: seção de planos e seção de vídeos (design)

Data: 09/12/2026 · Pedido do Fernando na thread "Refazer planos e vídeos do site" · Pranchas: `Projetos\bubbly\prancha-site-planos.html` e `prancha-site-videos.html`.

## Por quê
A seção de planos está feia: os cartões ficam desalinhados, o preço aparece cortado no carrossel, o mascote é gigante e não tem função, e o texto é denso. A seção de vídeos usa um carrossel 3D preso ao scroll que empurra a página para o lado, e no celular parece travada. A mudança vale para as duas páginas: salão (`index.html`) e barbearia (`barbearia.html`).

## Decisões do Fernando (09/12)
- Planos: a base é a **A (escolha guiada)**, com a **tabela da C** como comparação, melhorada. Tudo no **mesmo visual e com os mesmos componentes do app**, para padronizar.
- Vídeos: **C = Stories**: barrinhas no topo, troca sozinho e um toque na lateral avança ou volta. O título passa a ser "Um dia inteiro com a Bubbly."
- O botão do Empresa fica **"Em breve"** enquanto `available: false` no `plans.json` (PR 411).

## Abordagens consideradas para "mesmo componente do app"
1. **Recriar no CSS do site as peças do app com os mesmos tokens** (escolhida). O site é HTML estático sem build e já usa os tokens do app (`site.css`: `--primary`, `--soft`, `--line`, `.btn-tint`). Ganha: fica leve e sem build. Perde: a peça é copiada, não importada.
2. Ilha React compilada com os componentes do app. Ganha: o código é o mesmo. Perde: cria um build e um bundle grande num site estático.
3. Levar o site para dentro do Next. Ganha: um projeto só. Perde: é uma mudança grande, fora do escopo.

As peças espelhadas do app são: o seletor segmentado (`radiogroup` rounded-full bg-soft com o ativo em `bg-primary`), as linhas de rádio da faixa (rounded-2xl, borda `line`, marcada com `border-primary bg-soft`), a chave da Agenda automática (o `Switch` do app), o cartão rounded-2xl com borda `line` e o `.btn-tint`.

## Planos: o que se vê
- Cabeçalho: "PLANOS", título, frase curta, seletor Mensal/Anual ("−2 meses") e a faixa "Grátis no lançamento · aviso antes de cobrar" numa linha, sem mascote.
- Escolha guiada: um seletor "Atendo sozinha | Tenho equipe" (na barbearia, "Atendo sozinho"). Com equipe aparecem as faixas 2 a 3, 4 a 6 e 7 a 10 como linhas de rádio. Abaixo fica **um cartão** com o plano escolhido: preço (mensal ou anual com "≈ R$ x/mês"), 3 pontos, a chave da Agenda automática e o botão (Contratar ou Em breve).
- "Compare os planos": no desktop, uma tabela com 4 colunas (Preço, Mensagens, Agenda por profissional e comissão, WhatsApp oficial, Agenda automática, botão). No celular, uma lista com uma linha por plano (nome, para quem, preço, botão).
- "Tudo que está incluso e os limites" fica num `<details>` fechado: 7 recursos, os limites de mensagens, os pacotes e a regra de mais de 10 profissionais.
- Sem JS: aparece o cartão do Individual mensal, e a tabela e a lista com preços mensais e links. Os preços continuam escritos no HTML pelo `scripts/site-planos.mjs` (`data-price`).

## Vídeos: o que se vê
- Celular: título e frase, depois um "telefone" em tela cheia na largura, com 3 barrinhas de progresso, o vídeo mudo em loop, a legenda (título e frase) embaixo e áreas de toque à esquerda e à direita. O vídeo troca a cada 6 s **ou** quando o atual termina.
- Desktop: o texto e a lista numerada dos 3 vídeos à esquerda, o telefone à direita. Clicar na lista troca o vídeo.
- Rolagem normal: sai o GSAP pin e o `#track`. O vídeo só toca quando a seção está visível (IntersectionObserver) e pausa fora dela. Com `prefers-reduced-motion` não troca sozinho nem dá autoplay.
- Barbearia: ganha a mesma seção, com os 3 vídeos atuais até existirem versões de barbeiro (pergunta aberta ao Fernando).

## Fora do escopo
Mudar preço, a lógica de assinatura do app (PR 412) e os textos das outras seções.

## Deixado ao executor
Espaçamentos finos dentro dos tokens existentes e a ordem das classes CSS.
