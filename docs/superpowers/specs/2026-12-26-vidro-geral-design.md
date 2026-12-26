# Mais vidro nas telas (segunda rodada)

Pedido do usuário (26/12): campos de busca iguais ao da lupa, ícones do topo, cartões do Painel, o + da barra com 3 ações,
botões de ação no Action Button, campos de data e horário em vidro e 3 variações do menu lateral para escolher.

**Limites:** só na conta com a chave (`useGlass()`); sem a chave, o HTML e as classes são os de hoje e o motor não é baixado.
Sem dependência, tabela ou rota nova. O kit em `components/liquid-glass/` não é editado.

## Decisões
- **Muda decisões antigas dele:** Fab volta (antes "não usar"), Card em todo o Painel (antes só nos ganhos do dia), Search nos
  campos das telas (antes só na lupa), horário em vidro também fora do remarcar.
- **Botões:** uma peça só, `ui/Botao`, no lugar de `<button className="btn-tint">` e `btn-glass`. Roxo = Action Button (gota com o
  ícone, que se junta e gira enquanto salva e mostra o visto quando dá certo). Branco = vidro claro. O estado vem do próprio botão
  (`.spin` ou texto com "…") e do último aviso do app, sem inventar "salvo". Sem espaço para a gota, o ícone fica dentro.
  Fica de fora o que se repete em lista (o motor por linha pesa) e as páginas públicas do cliente.
- **Horário:** `ui/CampoHora` = botão de vidro que abre a roleta aprovada numa `Folhinha`. Sem a chave é o `<select>` de sempre.
- **Dia:** `CampoDia`, `DateField` e `DateRangeField` ganham o corpo de vidro.
- **Busca:** `ui/CampoBusca` = `CampoVidro` com a lupa dentro e o X de limpar.
- **+ da barra:** `GlassFab` do kit com Novo agendamento, Novo cliente e Bloquear horário. Um toque a mais para agendar, por escolha dele.
- **Painel:** `ui/Cartao` (seção com vidro parado) nas caixas da semana, mês, confirmações, próximo cliente, mês, pendências, vagas e atalhos.
- **Menu lateral:** escolhido "Painel único" (3 variações em prancha). Celular: o menu é o de hoje, mudam só os cards ("Vidro claro").

## Alternativas descartadas
- Usar `GlassActionButton` do kit em todo botão: ele controla o próprio andamento por promessa e diria "deu certo" em ação que falhou
  com aviso; e não cabe em botão de largura inteira.
- Pôr o vidro por fora, varrendo a página atrás de `.btn-tint`: mexeria no HTML que é do React.
