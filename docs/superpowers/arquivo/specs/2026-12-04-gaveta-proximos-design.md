# Gaveta dos Próximos e selo ☰ no avatar (celular) · design

Aprovado por Fernando em 04/12/2026 (pranchas em `Projetos\bubbly\headers-mobile\prancha-header-proximos.html`, variações C e D).

## Por quê
No celular o Painel mostra a Bolha, os ganhos e a grade do dia, mas não "quem é a próxima e quem vem depois" (o desktop tem a caixa "Próximo cliente"). O usuário quer essa informação a um toque/deslize, **sem mais um cartão dentro do Painel** e sem nada grande na tela (regra de visual leve).

## Escopo
- Só celular (`md:hidden`), só no Painel (`/agenda`), só quando o dia aberto é hoje.
- Header: o botão do avatar (`AppMenu`) ganha um selo ☰ pequeno no canto de baixo à direita. Tamanho 44 px igual. Menu continua o mesmo (folha que desce). Textos do topo já são os reais (saudação + data), não mudam.
- Lingueta: 30×104 px, roxa (`--primary`), colada na borda direita (~46% da altura), com o número de atendimentos que faltam hoje e uma setinha `‹`. Toque ou arrastar para a esquerda (> 40 px) abre. Some quando não sobra ninguém.
- Gaveta: painel flutuante de vidro pela direita (`right: 8px`, `top/bottom: 10px`, largura `calc(100% - 26px)`, raio 30), fundo escurecido. Título "Próximos de hoje", X para fechar; fecha também tocando fora, Esc e arrastando para a direita. Conteúdo: o `NextClient` do desktop (reaproveitado) e embaixo "Depois": hora, nome, serviço e situação (Confirmou / Sem resposta ainda / Pediu para remarcar) de quem vem depois.
- Reduzir movimento: sem animação de deslize.

## Fora de escopo
Desktop/tablet, outras abas, Empresa (vem em seguida na branch `claude/empresa`: chips Todas/profissional, bloco por profissional, aviso de mesmo horário, profissional só a dela, gerente sem valores). Os dados já saem por item com `startsAt` para o agrupamento futuro.

## Abordagens
1. **Dados junto com o Painel (escolhida):** o Painel já tem `rows` do dia; a próxima cliente sai de uma função extraída de `loadDashboard`. Abre sem carregar.
2. Carregar ao abrir (action): Painel mais leve, mas todo toque mostra carregando.
3. Tela nova: descartada (ações nunca viram página).

## Decisões do construtor (minhas)
- `count` = atendimentos abertos (pendente, confirmado, pediu remarcar) que ainda não acabaram, incluindo o que está em atendimento.
- "Depois" mostra até 5; o resto já está na grade.
