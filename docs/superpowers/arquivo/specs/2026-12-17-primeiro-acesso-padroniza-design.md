# Primeiro acesso: padronização clean (atalhos, Voltar e ícones)

**Estado:** aprovado pelo Fernando em 17/12/2026 ("A" nos atalhos e "Pode seguir"). Base: `origin/main` em `ca9156fb`.

## Por quê
O Fernando achou o primeiro acesso e o editor de mensagens com informação demais e atalhos escondidos. Quer todos os passos no mesmo estilo clean.

## O que muda
1. **Atalhos de dados (Nome, Serviço, Dia, Hora…) opção A:** no editor de mensagens e no de respostas, em qualquer tamanho de tela, ficam embaixo do texto, lado a lado e quebrando linha (o `InsertBar wrap` que hoje só o computador usa). Saem a barra presa acima do teclado e o botão "Inserir dado" que alternava a barra. Todos aparecem sem arrastar.
2. **Textarea:** 8 linhas (`tall`) também no celular.
3. **Voltar em Horários:** `EntryHours` passa a receber `onBack` (igual às outras telas) e `EntryFlow` liga `back("hours")`.
4. **Ícones:** os grupos da lista de mensagens (Ao agendar, Lembretes, Mudanças no horário) voltam a mostrar o ícone do grupo (`MESSAGE_GROUPS` já tem `icon` e `tint`), no primeiro acesso e em Ajustes. Nas telas do primeiro acesso sem arte, um ícone (`IconTile`) acima do título, no mesmo estilo.

## O que não muda
Banco, envio, textos padrão, ordem dos passos, o que cada passo grava.

## Não objetivos
Não reabrir a decisão do texto do 2º aviso (Tarefa 6 do plano de mensagens). Sem migration.

## Abordagens consideradas
- **A (escolhida):** atalhos embaixo do texto, quebrando linha. Todos visíveis; a folha rola um pouco mais.
- B: presos acima do teclado em duas linhas. Sempre à mão, mas cobrem o texto.
- C: uma linha com indicação de arrastar. Menos altura, parte escondida.

## Risco
`TemplateField.tsx` e `MessageEditor.tsx`/`RepliesEditor.tsx` vieram do PR 461; os testes de e2e de mensagens (`tests/e2e`) assumem a barra acima do teclado e precisam acompanhar.
