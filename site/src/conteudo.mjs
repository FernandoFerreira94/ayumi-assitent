/*
 * Textos das páginas novas do site (de fonte-site-3d/src/data.js e pages.js).
 * Os pedaços de tela do app (row, tag, wa...) são HTML de exemplo; os valores em R$ são só exemplos de agenda.
 * Preço do Bubbly não aparece aqui: só em src/features/billing/plans.json.
 */
export const row=(a,b,c='')=>`<div class="row"><div><b>${a}</b>${b?`<small>${b}</small>`:''}</div>${c}</div>`;
export const tag=(t,w)=>`<span class="tag${w?' w':''}">${t}</span>`;
export const wa=(...m)=>`<div class="zap">${m.map(x=>x[0]=='>'?`<p class="o">${x.slice(1)}</p>`:`<p>${x}</p>`).join('')}</div>`;
export const list=(...r)=>`<div class="list">${r.join('')}</div>`;
export const chips=(...c)=>`<div class="chips">${c.map(x=>x[0]=='*'?`<span class="on">${x.slice(1)}</span>`:x[0]=='-'?`<span class="off">${x.slice(1)}</span>`:`<span>${x}</span>`).join('')}</div>`;
export const dots=(n,t)=>`<div class="dots">${Array.from({length:t},(_,i)=>`<i class="${i<n?'f':''}">${i<n?'✓':''}</i>`).join('')}</div>`;
export const meter=(v,l)=>`<div class="meter ${l?'l':''}"><i style="--v:${v}%"></i></div>`;
export const R={ag:['agendamento-online','Ver o agendamento online'],le:['lembretes','Ver os lembretes'],pg:['sinal-e-pacotes','Ver sinal e pacotes'],fi:['financeiro-e-estoque','Ver financeiro e estoque']};

const PROS={
unhas:{m:'franja',n:'Unhas',who:'Manicure, pedicure e nail designer',resumo:'Manutenção na data certa, sinal da fibra e pacote de pé e mão.',scene:'unhas',
 h:'Sua mão ocupada. Sua agenda cheia.',s:'O Bubbly lembra cada cliente pelo seu WhatsApp, entende a resposta e mostra quem está na hora da manutenção.',
 lit:'Uma mão da cliente na mesa, a luva na sua e o celular tocando do lado. Com o Bubbly, o link mostra os horários livres, a mensagem sai sozinha e a agenda anota quem confirmou. *Você não larga a lixa.*',
 dt:'Uma terça na sua mesa',
 day:[['08:10','A Carla confirmou antes do primeiro café',wa('Oi, Carla! Seu horário é amanhã às 14:00. Pode confirmar?','>pode contar comigo 💅')+tag('Confirmada')],
 ['10:30','Alguém marcou pelo seu link',list(row('Júlia','Esmaltação em gel, sexta às 9:00',tag('Novo')))],
 ['13:40','A Bia não vem. A vaga já está pronta para divulgar',chips('09:00','*15:00','17:30')],
 ['16:20','O sinal da fibra caiu',`<p class="val">R$ 50</p><p>Sinal da Rê, pago pelo Mercado Pago</p>`],
 ['19:00','Hora de chamar quem precisa de manutenção',list(row('Ju','Gel feito há 21 dias',tag('Vence hoje',1)),row('Lia','Fibra feita há 18 dias',tag('Em 3 dias',1)))]],
 sv:['Esmaltação em gel','Fibra de vidro','Manutenção','Pé e mão','Banho de gel','Blindagem','Nail art','Spa dos pés'],
 note:['9h Carla (ligar!)','<s>10h Bia</s> 11h?','Ju pagou sinal??','15h vaga','comprar top coat'],app:[['Carla','9:00, pé e mão','Confirmada'],['Ju','11:00, manutenção','Sinal pago'],['Rê','15:00, fibra','Encaixada']],
 cards:[['A manutenção volta na data certa','Diga de quantos em quantos dias cada serviço volta. O Bubbly mostra quem chamar e já sugere o horário.',list(row('Ju, gel','Última vez há 21 dias',tag('Vence hoje',1)),row('Lia, fibra','Última vez há 18 dias',tag('Em 3 dias',1))),'le'],
 ['Peça o sinal antes da fibra','Peça o sinal pelo seu Mercado Pago ou pela sua chave Pix. O que falta aparece no dia do atendimento.',`<p class="val">R$ 50</p>`+list(row('Fibra de vidro','Falta R$ 130 no dia',tag('Sinal pago'))),'pg'],
 ['Pacote de pé e mão sem cartelinha','Venda quatro sessões por um link e deixe o horário fixo marcado. O saldo desce sozinho a cada visita.',list(`<div class="row"><div><b>Pé e mão, 4 sessões</b><small>2 usadas, 2 para usar</small></div></div>`)+'<div style="height:14px"></div>'+dots(2,4),'pg'],
 ['O top coat não acaba de surpresa','Registre o que chegou e o que cada serviço usa. Ao concluir com os produtos usados, o estoque baixa e o que passou do mínimo aparece para repor.',list(`<div class="row"><div style="flex:1"><b>Top coat</b><small>Restam 2, o mínimo é 3</small><div style="height:8px"></div>${meter(22,1)}</div></div>`,`<div class="row"><div style="flex:1"><b>Gel base</b><small>Restam 8</small><div style="height:8px"></div>${meter(76)}</div></div>`),'fi']],end:'Lixa na mão. Agenda em dia.'},
cabelo:{m:'cachos',n:'Cabelo',who:'Cabeleireiro, colorista e trancista',resumo:'Horário longo reservado, sinal antes da química e estoque da coloração.',scene:'cabelo',
 h:'Mecha leva horas. Agenda leva zero.',s:'O Bubbly cuida das mensagens enquanto a cor age, guarda os horários longos e cobra o sinal antes de você separar o descolorante.',
 lit:'Coloração não espera, trança não pausa e a cadeira do lado também quer atenção. O Bubbly manda o lembrete, entende o "vou atrasar dez minutos" e avisa você na hora. *O tempo da química continua sendo só da química.*',
 dt:'Um sábado de cadeira cheia',
 day:[['07:30','Seu dia chega pronto no celular',list(row('6 clientes hoje','A primeira às 9:00'),row('Sol e 27 graus','Previsão para hoje'))],
 ['09:15','A Fê vai atrasar e você já sabe',wa('>vou chegar uns 10 min depois')+tag('Atraso: a conversa fica com você',1)],
 ['11:00','Mecha marcada com três horas de folga',list(row('Mechas da Ana','11:00 às 14:00',tag('Sinal pago')))],
 ['15:30','O tonalizante baixou do estoque',`<div class="row"><div style="flex:1"><b>Tonalizante</b><small>Usou 1, restam 5</small><div style="height:8px"></div>${meter(55)}</div></div>`],
 ['20:00','O caixa fechou sem caderno',`<p class="val">R$ 1.240</p><p>Recebido hoje e o que ainda falta entrar</p>`]],
 sv:['Corte','Mechas','Coloração','Escova','Box braids','Hidratação','Progressiva','Penteado','Nagô'],
 note:['Ana mechas 11h','<s>Fê 9h</s> atrasou','quanto foi o tubo?','Lu escova 4/5??','ligar p/ Rosa'],app:[['Fê','9:10, corte','Precisa de você'],['Ana','11:00, mechas','Sinal pago'],['Lu','15:00, escova','Pacote 4 de 5']],
 cards:[['Três horas reservadas com três toques','Cada serviço tem a sua duração e o seu valor. Vários no mesmo horário somam sozinhos.',list(row('Mechas','3h','<b>R$ 380</b>'),row('Corte','45 min','<b>R$ 90</b>'),row('Total','3h45','<b>R$ 470</b>')),'ag'],
 ['Horário longo pede compromisso','O sinal ajuda a segurar a tarde inteira. Se a cliente faltar, ele pode ficar com você, pela regra que você escolher.',`<p class="val">R$ 120</p>`+list(row('Mechas da Ana','Falta R$ 260 no dia',tag('Sinal pago'))),'pg'],
 ['Pacote de escova que se controla','Cada visita desconta uma sessão. Você e a cliente sabem quantas faltam.',list(row('Escova, 5 sessões','4 usadas, 1 para usar'))+'<div style="height:14px"></div>'+dots(4,5),'pg'],
 ['A receita de cada coloração','Cadastre a receita do serviço. Ao concluir com os produtos usados, cada um sai do estoque.',list(`<div class="row"><div style="flex:1"><b>Tonalizante</b><small>Restam 5</small><div style="height:8px"></div>${meter(55)}</div></div>`,`<div class="row"><div style="flex:1"><b>Pó descolorante</b><small>Está acabando</small><div style="height:8px"></div>${meter(18,1)}</div></div>`),'fi']],end:'A cor age. O Bubbly também.'},
cilios:{m:'gatinho',n:'Cílios e sobrancelhas',who:'Lash, design e micropigmentação',resumo:'Quem volta em 15 dias, seu link na bio e sinal da micropigmentação.',scene:'cilios',
 h:'Fio a fio. Sem perder um horário.',s:'Enquanto a cliente descansa de olhos fechados, o Bubbly confirma a próxima e mostra quem está na semana da manutenção.',
 lit:'Duas horas de olhos fechados na maca e as suas mãos presas na pinça. Ninguém devia ter que escolher entre o fio perfeito e a resposta no WhatsApp. O Bubbly responde a confirmação e deixa na sua mão *só o que precisa de você.*',
 dt:'Uma quinta na sua maca',
 day:[['09:00','Volume russo, com a próxima já confirmada',wa('Oi, Paula! Seu horário é hoje às 11:30. Está de pé?','>tô a caminho')+tag('Confirmada')],
 ['11:10','Manutenção de 15 dias na lista',list(row('Nina','Cílios feitos há 15 dias',tag('Vence hoje',1)))],
 ['14:00','Duas clientes novas pelo link',list(row('Marina','Design, sábado às 10:00',tag('Novo')),row('Sol','Volume, sexta às 13:00',tag('Novo')))],
 ['17:45','Micropigmentação com sinal pago',`<p class="val">R$ 150</p><p>Sinal da Clara, pelo Mercado Pago</p>`],
 ['23:47','A resposta chegou. Você já dormia',wa('>consigo sim, até amanhã!')+tag('Confirmada')]],
 sv:['Volume russo','Fio a fio','Design de sobrancelha','Brow lamination','Lash lifting','Henna','Micropigmentação','Manutenção'],
 note:['Paula 11h30 ok?','<s>Nina</s> remarcar','15 dias da Sol?','Clara sinal 150','cola nova!!'],app:[['Paula','11:30, volume','Confirmada'],['Nina','14:00, manutenção','Confirmada'],['Clara','16:00, micro','Sinal pago']],
 cards:[['Quinze dias passam rápido','Cada técnica tem o seu prazo de volta. O Bubbly mostra quem chamar na semana certa.',list(row('Nina, volume','Última vez há 15 dias',tag('Vence hoje',1)),row('Sol, fio a fio','Última vez há 12 dias',tag('Em 3 dias',1))),'le'],
 ['Seu link no lugar do "tem horário?"','Ela escolhe o serviço, o dia e a hora. Você pode aprovar antes ou deixar entrar direto.',chips('-09:00','10:00','*13:00','-14:30','16:00'),'ag'],
 ['Micropigmentação com hora garantida','O sinal vai junto com o pedido e o saldo fica anotado até o dia.',`<p class="val">R$ 150</p>`+list(row('Micro da Clara','Falta R$ 350 no dia',tag('Sinal pago'))),'pg'],
 ['A cola não acaba no meio da aplicação','Avise o mínimo de cada produto e veja o que está baixo antes de abrir o dia.',list(`<div class="row"><div style="flex:1"><b>Cola</b><small>Resta 1, o mínimo é 2</small><div style="height:8px"></div>${meter(16,1)}</div></div>`,`<div class="row"><div style="flex:1"><b>Fios 0.07</b><small>Restam 6</small><div style="height:8px"></div>${meter(68)}</div></div>`),'fi']],end:'Olhar pronto. Próxima também.'},
estetica:{m:'rabo',n:'Estética e bem-estar',who:'Facial, corporal, depilação, massagem e podologia',resumo:'Pacote com horário fixo e lembrete que respeita a noite.',scene:'estetica',
 h:'Silêncio na sala. Agenda em movimento.',s:'Pacotes, horário fixo e lembretes para quem atende por sessão. O celular fica no silencioso e nada se perde.',
 lit:'Luz baixa, música calma e uma pessoa que veio para descansar. Seu celular não precisa vibrar na bancada. O Bubbly marca a próxima sessão do pacote, avisa quem vem amanhã e *guarda o que ficou combinado.*',
 dt:'Uma quarta sem interrupção',
 day:[['08:00','Sessão 3 de 10, no horário de sempre',list(row('Drenagem da Rosa','Toda quarta às 8:00'))+'<div style="height:14px"></div>'+dots(3,10)],
 ['10:15','Pacote vendido por link',`<p class="val">R$ 890</p><p>10 sessões, pagas pelo Mercado Pago</p>`],
 ['13:00','Pediu para trocar de dia',wa('>posso ir na quinta?')+tag('Quer remarcar, você decide',1)],
 ['16:30','Um compromisso seu bloqueou a agenda',list(row('Consulta médica','17:00, veio do Google Agenda',tag('Ocupado',1)))],
 ['18:40','A semana que vem já está quase cheia',chips('-Seg','-Ter','*Qua 14:00','-Qui','*Sex 9:00')]],
 sv:['Limpeza de pele','Drenagem','Massagem relaxante','Depilação','Peeling','Podologia','Modeladora','Radiofrequência'],
 note:['Rosa sessão 3 ou 4?','<s>qua 13h</s> quinta','pacote 10x pago?','sex 9h vaga','repor cera'],app:[['Rosa','8:00, drenagem','Sessão 3 de 10'],['Teca','10:00, limpeza','Confirmada'],['Davi','14:00, massagem','Confirmada']],
 cards:[['Dez sessões, um horário só','Venda o pacote, escolha o dia fixo e o Bubbly mantém as próximas semanas marcadas na sua agenda.',list(row('Drenagem, 10 sessões','Toda quarta às 8:00'))+'<div style="height:14px"></div>'+dots(3,10),'pg'],
 ['Lembrete com hora de silêncio','Você escolhe quantas horas antes cada aviso sai. Das 21h às 6h os lembretes não saem: ficam para as 6h.',wa('Oi, Teca! Amanhã às 10:00 tem limpeza de pele. Posso confirmar?','>pode sim')+'<div style="height:10px"></div>'+tag('Confirmada'),'le'],
 ['Cancelou? O valor vira crédito','Você define a regra de cancelamento. O extrato mostra sinal, crédito e devolução, sem conta de cabeça.',list(row('Crédito do Davi','Cancelou com 2 dias de antecedência','<b>R$ 60</b>')),'pg'],
 ['O link certo para quem indica','Mande seu link de agendamento. Quem já veio é reconhecido e repete o serviço com um toque.',list(row('Olá, Teca','Repetir limpeza de pele',tag('Repetir')))+'<div style="height:10px"></div>'+chips('09:00','*10:00','14:30'),'ag']],end:'Cuide de quem veio. A gente chama quem vem.'},
barbearia:{m:'topete',n:'Barbearia',who:'Barbeiros e barbearias',resumo:'A vaga que abriu, pacote de cortes e o caixa do dia.',scene:'barbearia',
 h:'Cadeira cheia. Agenda sem furo.',s:'O Bubbly lembra o cliente pelo seu WhatsApp, entende a resposta e mostra quem está na hora de voltar para o corte.',
 lit:'Máquina ligada, navalha na mão e o telefone tocando no balcão. O Bubbly confirma o das seis, avisa você quando o das sete diz que vai atrasar e mostra a vaga que abriu. Você só levanta a cabeça para chamar o próximo.',
 dt:'Uma sexta de cadeira cheia',
 day:[['09:00','O Léo confirmou do jeito dele',wa('Fala, Léo! Hoje às 18:00, corte e barba. Confirma?','>fechou, tô lá 👊')+tag('Confirmado')],
 ['12:20','Furou? A vaga já está pronta para o status',chips('10:30','*13:00','17:30')],['15:00','Pacote de quatro cortes vendido',`<p class="val">R$ 140</p>`+dots(1,4)],
 ['17:50','O Gui vai atrasar',wa('>chego em 10 min')+tag('Atraso: a conversa fica com você',1)],['20:30','Quem está na hora de voltar',list(row('Matheus','Degradê há 15 dias',tag('Vence hoje',1)),row('Caio','Barba há 12 dias',tag('Em 3 dias',1)))]],
 sv:['Corte','Barba','Degradê','Navalhado','Sobrancelha','Pigmentação','Corte e barba','Platinado'],
 note:['Léo 18h?','<s>Gui 17h30</s>','pacote do Caio 2/4','13h vaga','lâmina acabou'],app:[['Léo','18:00, corte','Confirmado'],['Gui','17:40, barba','Precisa de você'],['Caio','13:00, degradê','Encaixado']],
 cards:[['A volta do corte','Diga de quanto em quanto tempo cada serviço volta e veja quem chamar hoje.',list(row('Matheus, degradê','Última vez há 15 dias',tag('Vence hoje',1)),row('Caio, barba','Última vez há 12 dias',tag('Em 3 dias',1))),'le'],
 ['Pacote sem cartão furado','Quatro cortes, um link de pagamento e o saldo na ficha do cliente.',list(row('4 cortes','2 usados, 2 para usar'))+'<div style="height:14px"></div>'+dots(2,4),'pg'],
 ['O link na bio marca por você','O cliente escolhe o serviço e a hora. Você vê o nome na agenda.',chips('-17:00','*18:00','18:30','-19:00'),'ag'],
 ['Caixa do dia sem calculadora','O recebido e o que ainda falta entrar aparecem no topo da agenda. As despesas ficam no Financeiro.',`<p class="val">R$ 640</p>`+list(row('Falta receber hoje','3 clientes','<b>R$ 180</b>')),'fi']],end:'Navalha na mão. Próximo na porta.',cenaTitulo:'Dia normal ou sexta à noite, a cadeira não para.'}
};
const FN={
'agendamento-online':{n:'Agendamento online',d:'O cliente marca sozinho pelo seu link',h:'Seu link marca enquanto você atende.',s:'O cliente abre, escolhe e confirma pelo celular. Não instala nada e não cria senha.',
 st:[['Escolhe o serviço','Com o valor e o tempo que você cadastrou. Só aparece o que você quiser mostrar.','<h4>Studio da Lia</h4>'+list(row('Esmaltação em gel','1h30','<b>R$ 120</b>'),row('Pé e mão','1h15','<b>R$ 70</b>'),row('Fibra de vidro','2h30','<b>R$ 180</b>'))],
 ['Vê só o que está livre','Pausas, bloqueios e compromissos do Google já saem da lista. Não achou horário? Entra na lista de espera.','<h4>Quinta, 14 de janeiro</h4>'+chips('-09:00','10:30','-11:30','*14:00','15:30','-17:00')+'<div class="fim"><span class="btn p">Continuar</span></div>'],
 ['Confirma pelo WhatsApp','Chega um código no número dele. Da próxima vez, o celular já é reconhecido.','<h4>Digite o código que chegou no seu WhatsApp</h4>'+chips('4','8','1','7','2','*9')+list(row('Lembrar neste celular','Por 180 dias',tag('Ligado')))],
 ['Cai na sua agenda','Direto ou depois do seu ok, você escolhe. Com o Mercado Pago conectado, o sinal pode ser pago ali mesmo.','<h4>Horário marcado 💜</h4>'+list(row('Esmaltação em gel','Quinta às 14:00',tag('Confirmado')),row('Sinal','Pelo Mercado Pago','<b>R$ 40</b>'))]],
 f:[['Agenda aberta por 7, 14 ou 30 dias','Você decide até onde o cliente enxerga.'],['Lista de espera','Quem não achou horário deixa os dias e turnos que servem.'],['Repetir em um toque','Quem já veio vê o próprio histórico e marca o mesmo serviço.']],end:'Coloque o link na bio.'},
lembretes:{n:'Lembretes no WhatsApp',d:'Avisa, entende a resposta e anota',h:'Ele responde do jeito dele. A agenda entende.',s:'Dois avisos antes de cada horário, pelo seu número, com o texto que você escolher.',
 st:[['O aviso sai do seu número','Com nome, dia e hora. Você decide a antecedência e edita o texto.','<h4>Studio da Lia</h4>'+wa('Oi, Carla! Passando para lembrar do seu horário amanhã às 14:00. Pode confirmar?')],
 ['O cliente responde como quiser','Gíria, emoji ou a frase inteira.','<h4>Studio da Lia</h4>'+wa('Oi, Carla! Seu horário é amanhã às 14:00. Pode confirmar?','>pode contar comigo! 💜')],
 ['O Bubbly lê e responde','Quando tem certeza, confirma sozinho. Na dúvida, a conversa fica para você.','<h4>Studio da Lia</h4>'+wa('>pode contar comigo! 💜','Prontinho! Seu horário de amanhã às 14:00 está confirmado.')+tag('Entendeu: confirmou')],
 ['Sua agenda muda','E você recebe um aviso. Cancelar e remarcar sempre passam por você.','<h4>Amanhã</h4>'+list(row('Carla','14:00, gel',tag('Confirmada')),row('Bia','15:30, pé e mão',tag('Quer remarcar',1)),row('Ju','17:00, fibra',tag('Chamar',1)))]],
 f:[['Silêncio das 21h às 6h','Lembretes e respostas automáticas esperam até as 6h.'],['Quem não respondeu aparece','Você recebe um aviso e vê quem ainda não confirmou.'],['SAIR funciona','Quem não quer receber responde SAIR e o Bubbly para.']],end:'Menos mensagem. Mais resposta.'},
'sinal-e-pacotes':{n:'Sinal e pacotes',d:'Receba antes e controle as sessões',h:'Reservou? O sinal já caiu.',s:'Peça o sinal, venda pacotes por link e acompanhe o saldo de cada cliente num extrato só.',
 st:[['Peça o sinal ao agendar','Pelo seu Mercado Pago ou pela sua chave Pix.','<h4>Fibra de vidro</h4><p class="val">R$ 180</p>'+list(row('Pedir sinal','30% do valor','<b>R$ 54</b>'),row('Falta no dia','','<b>R$ 126</b>'))+'<div class="fim"><span class="btn p">Pedir sinal</span></div>'],
 ['O pagamento aparece sozinho','Pelo Mercado Pago, o horário muda para sinal pago sem você conferir extrato.','<h4>Rê, sexta às 15:00</h4>'+list(row('Sinal','Mercado Pago','<b>R$ 54</b>'))+tag('Sinal pago')],
 ['Venda o pacote por link','A pessoa paga pelo Mercado Pago e as sessões entram na ficha dela.','<h4>Pé e mão, 4 sessões</h4><p class="val">R$ 240</p>'+dots(0,4)+'<div class="fim"><span class="btn p">Enviar link</span></div>'],
 ['O saldo desce a cada visita','Cancelou? Vira crédito ou devolução, conforme a sua regra.','<h4>Ficha da Carla</h4>'+list(row('Pé e mão','2 usadas, 2 para usar'))+dots(2,4)+list(row('Crédito','Cancelamento de 03/12','<b>R$ 40</b>'))]],
 f:[['Horário fixo','As sessões do pacote ficam marcadas no mesmo dia e hora.'],['Extrato que não se apaga','Sinal, crédito, devolução e pacote no mesmo lugar.'],['O dinheiro vai para você','Cai na sua conta do Mercado Pago ou na sua chave Pix. O Bubbly não guarda o dinheiro.']],end:'Horário reservado. Valor garantido.'},
'financeiro-e-estoque':{n:'Financeiro e estoque',d:'O que entrou, o que saiu e o que falta',h:'O mês inteiro cabe na palma da mão.',s:'Cada atendimento concluído já entra na conta. Você só lança o que gastou.',
 st:[['Veja o dia','O que entrou e o que ainda falta receber.','<h4>Hoje</h4><p class="val">R$ 640</p>'+meter(78)+list(row('Falta receber','3 clientes','<b>R$ 180</b>'))],
 ['Separe as despesas','Marque "Repetir todo mês" e a despesa fixa entra sozinha.','<h4>Despesas de janeiro</h4>'+list(row('Aluguel','Fixa','<b>R$ 900</b>'),row('Produtos','Avulsa','<b>R$ 312</b>'),row('Internet','Fixa','<b>R$ 99</b>'))],
 ['Descubra o que mais rende','O gráfico mostra quanto cada serviço rendeu no mês.','<h4>Serviços do mês</h4>'+list(...[['Gel',88],['Fibra',64],['Pé e mão',41]].map(x=>`<div class="row"><div style="flex:1"><b>${x[0]}</b><div style="height:8px"></div>${meter(x[1])}</div></div>`))],
 ['Reponha antes de faltar','Conclua com os produtos usados e cada um sai do estoque.','<h4>Estoque</h4>'+list(`<div class="row"><div style="flex:1"><b>Top coat</b><small>Restam 2, o mínimo é 3</small><div style="height:8px"></div>${meter(22,1)}</div></div>`,`<div class="row"><div style="flex:1"><b>Gel base</b><small>Restam 8</small><div style="height:8px"></div>${meter(76)}</div></div>`)]],
 f:[['Esconda os valores','Um toque no olhinho antes de mostrar a tela para alguém.'],['Compra vira despesa','Chegou mercadoria? O gasto entra no financeiro junto.'],['Meta do mês','Defina quanto quer ganhar e veja quantos atendimentos faltam.']],end:'Fechou o dia. Fechou a conta.'}
};

const META = {
  unhas: { slug: "unhas", diaId: "terca", titulo: "Bubbly para unhas: agenda e lembretes no WhatsApp", descricao: "Agenda para manicure, pedicure e nail designer: lembrete no WhatsApp, sinal da fibra, pacote de pé e mão e quem chamar para manutenção." },
  cabelo: { slug: "cabelo", diaId: "sabado", titulo: "Bubbly para cabelo: horários longos e sinal", descricao: "Agenda para cabeleireiro, colorista e trancista: horários longos, sinal antes da química, pacote de escova e estoque." },
  cilios: { slug: "cilios-e-sobrancelhas", diaId: "quinta", titulo: "Bubbly para cílios e sobrancelhas: manutenção em dia", descricao: "Agenda para lash, design e micropigmentação: lista de manutenção, link de agendamento, sinal e estoque de cola." },
  estetica: { slug: "estetica", diaId: "quarta", titulo: "Bubbly para estética e bem-estar: sessões e pacotes", descricao: "Agenda para facial, corporal, depilação, massagem e podologia: pacote com horário fixo, lembrete com hora de silêncio e crédito." },
  barbearia: { slug: "barbearia", diaId: "sexta", titulo: "Bubbly para barbearia: cadeira cheia, agenda sem furo", descricao: "Agenda para barbeiros: lembrete no WhatsApp, vaga que abriu, pacote de cortes e caixa do dia." },
};
const META_FN = {
  "agendamento-online": { slug: "agendamento-online", titulo: "Agendamento online do Bubbly: o cliente marca sozinho", descricao: "Seu link de agendamento mostra só os horários livres, confirma por código no WhatsApp e cai direto na sua agenda." },
  lembretes: { slug: "lembretes-whatsapp", titulo: "Lembretes no WhatsApp: o Bubbly entende a resposta", descricao: "Dois avisos antes de cada horário, pelo seu número. O Bubbly lê a resposta do cliente e atualiza a agenda." },
  "sinal-e-pacotes": { slug: "sinal-e-pacotes", titulo: "Sinal e pacotes: receba antes e controle as sessões", descricao: "Peça o sinal pelo Mercado Pago ou Pix, venda pacotes por link e acompanhe o saldo de cada cliente num extrato só." },
  "financeiro-e-estoque": { slug: "financeiro-e-estoque", titulo: "Financeiro e estoque: o que entrou, saiu e falta", descricao: "Cada atendimento concluído entra na conta. Lance despesas, veja o que mais rende e reponha o estoque antes de faltar." },
};

export const PROFISSOES = Object.fromEntries(
  Object.entries(PROS).map(([k, p]) => [k, { chave: k, mascote: p.m, nome: p.n, ...META[k], ...p }]),
);
export const FUNCOES = Object.fromEntries(
  Object.entries(FN).map(([k, f]) => [k, { chave: k, mascote: "bolha", nome: f.n, ...META_FN[k], ...f }]),
);
export const EQUIPES = {
  chave: "equipes", slug: "equipes", mascote: "polvo", nome: "Equipes",
  who: "Salão, barbearia e clínica com equipe",
  resumo: "Agenda por profissional e comissão calculada. Em breve.",
  titulo: "Bubbly para equipes: cada um na sua agenda",
  descricao: "Para salão, barbearia e clínica com mais de uma pessoa atendendo: agenda por profissional, acesso do tamanho certo e fechamento sem planilha.",
  h: "Cada um na sua agenda. E você vê todas.",
  s: "Para salão, barbearia e clínica com mais de uma pessoa atendendo. O plano Empresa ainda não está à venda.",
  f: [["Agenda por profissional", "Cada pessoa com a sua cor, os seus serviços e o seu horário."], ["Acesso do tamanho certo", "Quem gerencia cuida da agenda de todos. Cada profissional vê só a própria agenda."], ["Fechamento sem planilha", "Comissão, parceria ou aluguel calculados no período que você escolher."], ["Números da equipe", "Produção, ocupação e onde ainda sobra horário."]],
  end: "Uma equipe. Uma agenda só.",
};
// O id do dia não pode ser "dia": home.css já usa #dia (início).
// Ordem em que as profissões aparecem em menus e listas.
export const ORDEM = ["unhas", "cabelo", "cilios", "estetica", "barbearia"];
