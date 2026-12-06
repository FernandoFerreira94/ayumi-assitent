# Animação de scroll da /barbearia (Topete) · desenho

**Por quê:** o dono não gostou do scroll antigo da página da barbearia e pediu o mesmo tipo de cena da página da Bolha (salão).

**Escopo aprovado (04/12):** topo + passos empilhando + mascote final pulando. Sem seção "Um dia" nova. Não tocar na seção de planos nem na chave Salão | Barbearia.

## Abordagens
1. **Mesmo mecanismo da Bolha, com roteiro próprio do Topete (escolhida).** GSAP + ScrollTrigger + Lenis já servidos pelo site. O Topete é um corpo só (não tem os 4 círculos da Bolha), então em vez de se dividir ele solta 4 ferramentas douradas que pousam nos cartões.
2. Copiar a Bolha literalmente (dividir o mascote): não cabe no desenho do Topete.
3. Vídeo/Lottie pronto: mais peso no celular e sem vídeo próprio da barbearia.

## Cena do topo (preso, ~2200 px no celular, 2600 no computador)
1. Texto sobe e some; Barba e Boné saem para os lados; o Topete vai ao centro e gira.
2. Solta tesoura, pente, navalha e bigode (traço do login do Topete) em discos dourados; cada um pousa no ícone de um cartão: Lembra, Entende, Organiza, Avisa.
3. Cartões somem, ferramentas voltam, o Topete pula.
4. Celular sobe; o Topete encolhe e senta no topo dele; conversa de WhatsApp aparece ("fechou, tô lá 👊", "IA entendeu: confirmou") e chega o aviso "Léo confirmou".

Fundo: ferramentas douradas leves em canvas (`js/topete.js`), pausa fora da tela. Olhos abertos, piscando e seguindo o cursor (pedido de 04/12).

## Regras
- `prefers-reduced-motion`: página parada, como antes (cena escondida).
- Celular de 320 a 390 px sem cortes; computador a partir de 901 px.
- Só arquivos do site: `site/public/barbearia.html`, `site/public/js/topete.js`.
