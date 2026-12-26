# Liquid Glass: o que faltava das pranchas e padrão único

**Quem pediu e por quê:** WebCode, 25 e 26/12. As pranchas aprovadas (16 grupos) ainda não estavam todas no app, e telas vizinhas misturam componentes velhos e novos. Aprovação em aberto ("pode fazer levantamento e fazer tudo"); ele valida antes de abrir aos clientes.

**Regra de sempre:** tudo só na conta com a chave (`useGlass()`). Sem a chave, a tela fica igual e nada do motor é baixado.

## A. O que faltava (comparação das 21 pranchas com a main 7efb35b)
| Prancha | Falta | Como fica |
|---|---|---|
| 16 Tabs, "Em todas as abas" | Produtos e estoque, Pagamentos do Financeiro, Calendário do iPhone, mascote | Gota de vidro (`TabsLens`), no formato das demais |
| 16 Tabs, "Onde não usar" + 4 Chips | Filtro do Histórico do cliente (rola de lado) | Pílulas com visto, sem gota |
| 2 Banner | Aviso "Conta só para consulta" | Faixa de vidro com ícone e botão |
| 13 Search, "Usar na lupa" | Lupa só acha telas | Um campo que acha clientes, serviços e telas, com três filtros que saem do campo; vazio = "Mais usados" |
| 12 Player, "Opção 1" | Áudio do cliente aparece como "[áudio]" | Balão de 56 px: botão roxo, linha que arrasta e o tempo; "Baixando o áudio" e "O áudio não baixou" |

Fica de fora por decisão dele: **Rating** ("Guardar para a Avaliação", função nova que grava nota). O resto das pranchas já estava no app.

## B. Padrão único
1. **Controles de trocar** (Gestão, Agendamentos, exportar, avisos, quem faz, planos e cobrança): a mesma gota das abas.
2. **Pílulas de escolha**: mesma cara do Chips aprovado (roxa com visto quando marcada). Só CSS, porque o próprio limite da prancha 4 é "muito vidro pesa".
3. **Perguntas de desligar** que ficam na página (Mercado Pago, WhatsApp do suporte): `Pergunta`, como Sair e WhatsApp. Dentro de folha continua embutida (prancha 6).
4. **Salvar cadastro**: `SaveButton` onde ainda é o botão antigo (prancha 1: "no sucesso o botão avisa, no erro o aviso do topo continua").
5. **Avisos**: mesmo canal (`notify`), toda falha com texto que diz o que fazer.
6. **Datas**: o calendário redondo do app no lugar do campo de data do navegador, onde ainda sobra. Horas ficam como estão (prancha 14).

## Decisões de construção
- **Áudio não é guardado.** A conversa pede ao WhatsApp na hora de ouvir, passa pelo servidor e vai para o aparelho. Alternativa: guardar no banco, como o comprovante. Descartada: voz é dado pessoal, ocupa espaço e pediria migração. Preço: áudio antigo, que o WhatsApp já apagou, mostra "O áudio não baixou".
- Só pela Evolution. Na Meta o download usa outro id, que não é gravado; ali segue "[áudio]".
- Áudio vem em MP4 (`convertToMp4`), porque iPhone antigo não toca o formato do WhatsApp.
- **Busca de dados** é uma ação do servidor com o recorte de quem está logado (`scopeFor`); profissional não acha cliente dos outros. Telefone sai mascarado como na lista. Nada digitado vai para log.
- Serviço achado abre em Serviços já filtrado pelo nome; cliente abre a ficha (`/clientes?c=`).
- Nenhuma dependência nova, nenhuma migração.
