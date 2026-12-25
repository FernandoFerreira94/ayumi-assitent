# Admin em blocos: desenho

**Por quê:** no /admin não dá para ver onde um assunto começa e termina. Uso principal: celular do dono.

**Causas no código**
- No celular `--bg` é `#fdfdff` e vários cartões são só `rounded-2xl bg-surface`, sem borda nem sombra (Suporte, Avisos, Respostas, Feedback, Frases). Outros usam `adminCard`. São duas receitas de cartão.
- `/admin/suporte`: um cartão reúne conexão, IA, agente e número público; o rótulo "WhatsApp do suporte" aparece duas vezes; as abas ficam fora da lista.
- Títulos soltos sobre listas e indicadores soltos sem título de grupo (Uso, Respostas, Feedback, Visão geral).
- A faixa de menu do celular (11 itens) não rola até a tela aberta.

**Meta:** todo conteúdo do /admin fica em um bloco com cabeçalho, borda e fim visível. Reconhecer o assunto de qualquer controle sem ler o resto.

**Fora do escopo:** regras, dados, permissões, actions, tabelas, app do salão, folhas de detalhe (chamado, assinante) e nomes das telas.

## Caminhos (escolhido: 1, em 24/12)
1. **Blocos com cabeçalho (recomendado).** Separação mais forte; um componente só. Custo: telas um pouco mais altas.
2. Lista estilo Ajustes do iPhone. Mais leve, mas o título solto separa menos.
3. Abas Chamados/Configurar no Suporte. Tela curta, mas esconde a queda do WhatsApp e não resolve as outras páginas.

## Desenho do caminho 1
- **`AdminBlock`** (novo, `features/admin/ui`): ícone, título `h2`, dica curta, espaço à direita (contagem, situação ou ação), corpo e rodapé opcional. Borda, sombra suave, cabeçalho levemente tingido. Itens internos são linhas separadas por traço, nunca cartão dentro de cartão. Substitui `adminCard`.
- **Fundo do painel:** `--page` liso no /admin, sem as manchas de cor. O app do salão não muda.
- **Indicadores:** células dentro de um bloco com título, no lugar de cartões soltos.
- **Menu do celular:** rola até a tela aberta; o voltar fica fixo à esquerda.

| Página | Blocos, na ordem |
|---|---|
| Suporte | faixa de queda (se houver), Chamados (abas dentro), Conversas com você (se houver), Conexão do WhatsApp, Respostas automáticas, Número mostrado no app. No computador: trabalho à esquerda, configuração à direita |
| Visão geral | Neste mês (com seletor), Estabelecimentos hoje, Parados, Chegaram em 30 dias, Últimos 12 meses (2 gráficos), Cobrança |
| Assinantes | Assinaturas (ou cobrança desligada), Plano de teste |
| Pagamentos | Resumo do mês (com seletor), Pagamentos (filtros e exportar) |
| Recebimento | Conta do Mercado Pago, Trocar de conta |
| Uso | Resumo do mês (com seletor), Por estabelecimento |
| Avisos | No ar, Novo aviso, Encerrados. No computador, Novo aviso continua à esquerda |
| Frases do mês | Situação do mês, Frases por grupo (acordeão); Aprovar continua fixo embaixo |
| Respostas | Resumo, Para analisar, Já analisadas |
| Feedback | Resumo, Respostas |
| Segurança | Aparelhos conectados, Últimos acessos (linhas no celular, tabela no computador) |

**Cuidados:** manter `#whatsapp-suporte`, o código de pareamento ao ligar o agente, `aria-labelledby` em cada bloco, alvos de 44 px, campos de 16 px e axe sem falhas. Textos usados pelos e2e mudam junto com o teste.

**Pronto quando:** as 11 telas usam só `AdminBlock`, conferidas em 375, 820 e 1440 px; tipos, lint, testes e e2e do admin passam.

## Fase 2: Liquid Glass (aprovada em 24/12; CSS e abas implementados, ver o plano `2026-12-24-admin-vidro.md`)
- Os blocos valem nos dois temas. O vidro aparece só na conta WebCode até o dono validar; o tema atual continua sendo o padrão.
- Depende da biblioteca de vidro e da chave por conta, que ainda não estão no projeto (rollout em etapas; administração é a última).
- Onde entra: Tabs nos filtros de Chamados; Chips em Assinantes e Respostas; Button Group no seletor de mês; Search e Pagination (acima de 20) em Assinantes; Select no plano de teste; Dialog ao desconectar o WhatsApp; Action Button ao salvar, publicar e aprovar; Toast nas confirmações.
- Listas continuam sobre branco; as chaves de ligar não mudam.
