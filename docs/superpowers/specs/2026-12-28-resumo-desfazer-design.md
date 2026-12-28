# Resumo antes de Desfazer e Refazer

**Pedido:** antes de desfazer ou refazer, ver o que vai acontecer e confirmar.

**Desenho:** todo Desfazer/Refazer abre a `Conferencia` (mesma tela das ações do Calendário). O servidor ensaia o próprio `undoAction` num savepoint e devolve o horário antes e depois; o texto sai dessa diferença. Nada é gravado nem enviado antes do último botão. Ao confirmar, o selo do resumo é comparado: se mudou, nada é feito (`CHANGED`) e o resumo recarrega.

**Abordagens:** (a) ensaio no servidor (escolhida: diz o efeito real); (b) texto montado no cliente a partir da lista (mais leve, mas erra em carteira, sinal e aviso desligado).

**Sino:** o sino é um `<dialog>` modal, que cobriria a folha. Lá o toque fecha o sino e abre "Últimas ações" já com o resumo.

**Fora:** ação em lote (já bloqueada), botões Editar/Remarcar/Cancelar da linha.
