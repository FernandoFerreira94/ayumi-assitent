-- 0157 · Base de ajuda do agente de suporte (artigos iniciais).
-- Texto escrito a partir de docs/modulos/*.md e de src/features/bolha/knowledge.ts. Sem preço (valores ainda
-- pendentes) e sem nome de pessoa. Rollback: DELETE FROM support_articles WHERE slug IN (select slug …) ou TRUNCATE.
-- Para corrigir um texto depois, use UPDATE em outra migration; ON CONFLICT cobre rodar de novo.

INSERT INTO support_articles (slug, title, body, keywords, audience) VALUES

('agenda-marcar-cliente', 'Marcar uma cliente na agenda',
$b$1. Abra a Agenda e toque no horário livre (ou no botão de novo agendamento).
2. Escolha a cliente (a busca acha enquanto você digita) e um ou mais serviços.
3. Se quiser, coloque desconto, valor adicional ou sinal.
4. Salve. O app pergunta antes de avisar a cliente no WhatsApp.$b$,
ARRAY['marcar','agendar','agendamento','horário','horario','novo agendamento','encaixe','marcar cliente','agenda'], 'dono'),

('agenda-remarcar-cancelar', 'Remarcar ou cancelar um agendamento',
$b$1. Abra o agendamento na Agenda.
2. Para remarcar, escolha o novo dia e horário. Para cancelar, use a opção de cancelar.
3. O app sempre pergunta antes de avisar a cliente no WhatsApp sobre a mudança.
Se a cliente já tinha pago sinal, o valor fica como crédito dela na carteira.$b$,
ARRAY['remarcar','cancelar','desmarcar','mudar horário','mudar horario','trocar horário','cancelamento','reagendar'], 'dono'),

('agenda-confirmar-concluir', 'Confirmar e concluir atendimentos',
$b$Abra o agendamento e mude o status: confirmado quando a cliente confirma, concluído depois do atendimento. O que ficou sem fechar aparece em Pendências para você resolver de uma vez.$b$,
ARRAY['concluir','confirmar','status','pendências','pendencias','fechar atendimento','finalizar','falta','faltou'], 'dono'),

('agenda-bloquear-horario', 'Bloquear um horário ou pausa',
$b$Na Agenda, crie um bloqueio no dia e horário desejados (almoço, folga, compromisso). Horários bloqueados não aparecem como vaga livre. Compromissos do Google e do iPhone, quando ligados, também entram como horário ocupado.$b$,
ARRAY['bloquear','bloqueio','folga','pausa','almoço','almoco','horário ocupado','férias','ferias'], 'dono'),

('vagas-divulgar', 'Divulgar vagas livres no WhatsApp ou Instagram',
$b$1. Configure seu expediente por dia da semana (com pausa).
2. Abra as vagas livres e escolha o serviço.
3. Toque em Copiar texto para divulgar e cole no WhatsApp ou Instagram.
Tocar numa vaga abre direto o agendamento.$b$,
ARRAY['vagas','divulgar','horários livres','horarios livres','expediente','instagram','status','agenda aberta'], 'dono'),

('clientes-cadastrar-importar', 'Cadastrar e importar clientes',
$b$Em Clientes, toque em adicionar para cadastrar uma por uma (a cliente pode não ter telefone). Para trazer várias de uma vez, importe do Google Contatos, de um arquivo .vcf ou .csv, do iCloud (vCard exportado) ou, no app da loja, da agenda do celular. A busca acha enquanto você digita.$b$,
ARRAY['clientes','cadastrar','importar','contatos','vcf','csv','google contatos','lista de clientes','cadastro'], 'dono'),

('clientes-sumidas-aniversario', 'Chamar de volta quem sumiu e dar parabéns',
$b$A ficha da cliente mostra visitas, faltas, crédito, pacotes e aniversário. O app mostra quem está sumida para você chamar de volta. Nos aniversários você manda parabéns com um presente de desconto, ou deixa automático às 9h.$b$,
ARRAY['sumida','sumiu','voltar','retorno','aniversário','aniversario','parabéns','parabens','presente','desconto'], 'dono'),

('servicos-cadastrar', 'Cadastrar e ajustar serviços',
$b$Em Serviços você define nome, valor, duração, categoria, cor no calendário e quando a cliente costuma voltar. O preço e o tempo de cada agendamento saem daqui. Dá para pausar um serviço sem perder o histórico, duplicar e arrastar para mudar a ordem.$b$,
ARRAY['serviços','servicos','preço','preco','valor','duração','duracao','tabela de preços','cadastrar serviço','pausar serviço'], 'dono'),

('produtos-estoque', 'Controlar produtos e estoque',
$b$Em Menu > Gestão > Produtos você cadastra o que vende e o que usa no atendimento, registra entrada, uso e perda, e o app avisa quando está acabando. Ao concluir um atendimento ele pode dar baixa nos produtos usados. A venda pela conta da cliente ainda não existe.$b$,
ARRAY['produtos','estoque','revenda','acabando','baixa','insumos','mercadoria'], 'dono'),

('whatsapp-conectar', 'Conectar o WhatsApp do estúdio',
$b$1. Abra Ajustes e entre na seção de WhatsApp.
2. Toque em conectar e informe o número do estúdio.
3. Digite no WhatsApp o código de pareamento que o app mostrar (em Aparelhos conectados > Conectar com número de telefone).
Os lembretes e avisos às clientes passam a sair desse número. Se desconectar, repita o passo a passo.$b$,
ARRAY['whatsapp','conectar','parear','código de pareamento','codigo de pareamento','desconectou','qr','número do estúdio','não envia','nao envia'], 'dono'),

('lembretes-configurar', 'Lembretes automáticos e mensagens',
$b$Em Ajustes > Mensagens (Central de mensagens) você liga e desliga e edita os textos: Agendamento, 1º aviso (padrão 24 h antes), 2º aviso (padrão 3 h antes), Remarcação, Cancelamento e Respostas da cliente. A cliente confirma, remarca ou cancela respondendo no WhatsApp. Há horário de silêncio: nada sai de madrugada. Se a cliente não responde, você é avisada.$b$,
ARRAY['lembrete','lembretes','aviso','mensagem','confirmação','confirmacao','24 horas','silêncio','texto da mensagem','central de mensagens'], 'dono'),

('agenda-automatica', 'Agenda automática pelo WhatsApp (IA)',
$b$A cliente pede horário pelo WhatsApp e a IA responde, marca, remarca e cancela sozinha; você só recebe o aviso. É um adicional ao plano, com franquia de mensagens por profissional e aviso aos 80% do uso. A IA só afirma o que está na sua agenda e passa para você o que não souber resolver.$b$,
ARRAY['agenda automática','agenda automatica','ia','robô','robo','atendente virtual','responder cliente','marcar sozinha','franquia'], 'todos'),

('link-publico-agendamento', 'Link para a cliente marcar sozinha',
$b$Seu estabelecimento tem um link público: a cliente escolhe serviço, dia e horário sem precisar de login nem de baixar nada. O celular dela fica lembrado por 180 dias e ela vê o próprio histórico. Com Mercado Pago conectado, pode pagar o sinal ou o valor total na hora (a reserva fica 30 minutos); sem ele, o serviço com sinal manda chamar no WhatsApp. Divulgue o link no Instagram e no WhatsApp.$b$,
ARRAY['link','agendamento online','link público','link publico','cliente marcar sozinha','bio do instagram','reserva','fila de espera'], 'todos'),

('sinal-pix-carteira', 'Sinal, crédito e pacotes das clientes',
$b$A carteira guarda o dinheiro da cliente dentro do estabelecimento: sinal para reservar, o que falta pagar, crédito quando ela cancela, devolução e pacotes de sessões. Tudo fica num extrato que não se apaga. O sinal pode ser cobrado por link do Mercado Pago ou por Pix próprio, com taxa do cartão opcional.$b$,
ARRAY['sinal','pix','crédito','credito','carteira','pacote','pacotes','sessões','sessoes','devolução','extrato','mercado pago'], 'dono'),

('financeiro-resumo', 'Financeiro: previsto, recebido e gastos',
$b$Na aba Finanças você vê quanto já recebeu, quanto ainda vai receber, os gastos (avulsos ou fixos todo mês) e o saldo do mês, com meta, taxa do cartão e valor líquido. Há gráfico por serviço e por categoria de gasto, e a lista de clientes que ainda devem ou pagaram adiantado.$b$,
ARRAY['financeiro','finanças','financas','recebido','previsto','gastos','despesas','saldo','meta','lucro','faturamento'], 'dono'),

('equipe-adicionar-profissional', 'Adicionar profissional ou colaborador',
$b$O plano Individual é para quem atende sozinha. Para ter equipe, use o Plano Empresa: cada profissional tem a própria agenda e os serviços que atende, e cada login vê só o que pode. Profissional não vê plano nem pagamento. Se precisar de mais gente do que a faixa do plano, o app deixa subir de faixa sozinho.$b$,
ARRAY['equipe','profissional','colaborador','funcionária','funcionaria','adicionar','empresa','login','convite','faixa'], 'dono'),

('planos-resumo', 'Planos da Bubbly',
$b$Plano Simples (Individual): para quem atende sozinha, com agenda, lembretes, vagas, clientes e financeiro. Agenda automática: adicional em que a IA marca pelo WhatsApp. Plano Empresa: salão com equipe, preço por faixa (2 a 3, 4 a 6, 7 a 10 profissionais) e painel da equipe. Os valores estão sendo atualizados; o link da tabela é https://bubbly.app.br.$b$,
ARRAY['plano','planos','preço','preco','quanto custa','valor','mensalidade','empresa','individual','simples','assinatura'], 'todos'),

('teste-7-dias-cobranca', 'Teste grátis e cobrança',
$b$Até 31/12 o uso é grátis, sem cartão. A partir de 1º de janeiro cada conta tem 7 dias de teste grátis e depois escolhe um plano para continuar. Não há fidelidade: dá para cancelar quando quiser, e a equipe ajuda no cancelamento.$b$,
ARRAY['teste','teste grátis','teste gratis','7 dias','cobrança','cobranca','cancelar plano','fidelidade','cartão','cartao','grátis','gratis'], 'todos'),

('login-senha', 'Entrar no app e recuperar a senha',
$b$Na tela de entrada você pode entrar com Google ou com e-mail. Esqueceu a senha? Toque em Continuar com e-mail e depois em Esqueci minha senha: chega um e-mail com o link para criar outra. Confira também o spam.$b$,
ARRAY['senha','esqueci','entrar','login','acesso','não consigo entrar','nao consigo entrar','e-mail','google','recuperar'], 'todos'),

('instalar-app', 'Instalar o app no celular',
$b$A Bubbly funciona no navegador do celular e do computador e pode ser instalada na tela inicial, sem baixar nada pesado. No Android há também o app da loja, com um widget que mostra o próximo atendimento na tela inicial. As clientes não precisam instalar nada, só respondem no WhatsApp.$b$,
ARRAY['instalar','app','celular','android','iphone','loja','widget','tela inicial','baixar','navegador'], 'todos'),

('google-agenda-calendario', 'Google Agenda e Calendário do iPhone',
$b$Entrando com Google, cada agendamento aparece também no Google Agenda (a cliente com e-mail recebe o convite) e o que você já tem marcado lá entra como horário ocupado. No iPhone sem Google, dá para assinar um link do Calendário que o próprio iOS atualiza. Não use os dois ao mesmo tempo, senão os eventos aparecem repetidos. Desligar apaga o que veio do Google.$b$,
ARRAY['google agenda','calendário','calendario','iphone','icloud','sincronizar','agenda do google','duplicado'], 'dono'),

('ajuda-suporte-app', 'Falar com a equipe pelo app',
$b$No app, abra Ajustes > Ajuda e suporte para escrever para a equipe e receber a resposta no celular. Os avisos importantes aparecem no Painel. Para achar qualquer tela, use a lupa no topo.$b$,
ARRAY['suporte','ajuda','falar com atendente','equipe','problema','erro','bug','contato','atendente'], 'todos'),

('bubbly-o-que-e', 'O que é a Bubbly e como começar',
$b$A Bubbly é um app de agenda para salão, estúdio de beleza e profissional autônoma. Marca clientes em poucos toques, manda lembrete pelo WhatsApp do próprio salão (a cliente confirma, remarca ou cancela respondendo), divulga vagas livres, cadastra clientes com histórico e aniversário e controla o financeiro. Para começar: crie a conta em https://bubbly.app.br, cadastre os serviços e conecte o WhatsApp.$b$,
ARRAY['o que é','o que e','como funciona','bubbly','começar','comecar','criar conta','conhecer','quero testar','interessada'], 'interessado'),

('bubbly-o-que-nao-faz', 'O que a Bubbly não faz',
$b$A Bubbly não emite nota fiscal, não faz maquininha de cartão, não manda mensagem em massa ou propaganda para lista de contatos e não atende por ligação. Para essas necessidades, a recomendação honesta é usar uma ferramenta específica junto com a Bubbly.$b$,
ARRAY['nota fiscal','maquininha','mensagem em massa','disparo','ligação','ligacao','não faz','nao faz','tem nota','propaganda'], 'interessado'),

('bubbly-whatsapp-cliente-usa', 'Como o WhatsApp funciona para a cliente',
$b$Os lembretes saem do número do próprio salão, conectado no app. A cliente não instala nada: ela só responde a mensagem no WhatsApp (confirmar, remarcar ou cancelar). Quem quiser parar de receber mensagens da Bubbly pode mandar PARAR.$b$,
ARRAY['whatsapp','meu número','meu numero','cliente precisa baixar','como a cliente recebe','parar','lembrete'], 'interessado')

ON CONFLICT (slug) DO NOTHING;
