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
/* Pedaços do app como ele é (agenda, retorno, sinal e estoque), para os cartões do dia. */
export const ev=(cor,nome,det,etq,valor='')=>`<div class="ev ${cor}"><div><b>${nome}</b><small>${det}</small></div><div class="ld">${etq?tag(etq):''}${valor?`<em>${valor}</em>`:''}</div></div>`;
export const sinal=(pago,falta)=>`<div class="sinal"><i></i><b>Sinal ${pago} · falta ${falta}</b></div>`;
export const ret=(nome,sub)=>`<div class="row ret"><div><b>${nome}</b><small>${sub}</small></div><span class="hor">Horários</span></div>`;
export const prod=(nome,det,un,baixo)=>`<div class="row prod"><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/></svg></i><div><b>${nome}</b><small>${det}</small></div><span class="tag${baixo?' w':''}">${un}</span></div>`;
/* O que cada captura do app (site/public/img/app/<tema>/<tela>.webp) mostra: vira o texto alternativo. */
export const TELAS={
painel:'Painel do Bubbly, com o resumo do dia e os próximos horários',
agenda:'Agenda do dia no Bubbly, com horários confirmados e sinal pago',
retorno:'Lista Para chamar do Bubbly, com quem passou do prazo de voltar',
sinal:'Atendimento no Bubbly com o sinal pago e o valor que falta',
pacote:'Ficha da cliente no Bubbly com o pacote de 4 sessões e 2 usadas',
estoque:'Estoque no Bubbly, com os produtos para repor',
novo:'Novo agendamento no Bubbly, somando duração e valor de dois serviços',
link:'Link de agendamento com os dias e os horários livres',
mensagem:'Tela do Bubbly para escrever o aviso e escolher a antecedência',
extrato:'Extrato da cliente no Bubbly, com crédito e pacote',
'link-servicos':'Link de agendamento com os serviços, a duração e o valor de cada um',
'link-codigo':'Link de agendamento pedindo o código que chegou no WhatsApp',
'link-pronto':'Link de agendamento com a confirmação do horário marcado',
confirmacoes:'Agenda no Bubbly com horários confirmados e um pedido para remarcar',
'pedir-sinal':'Tela do Bubbly para pedir o sinal de um horário',
'vender-pacote':'Venda de pacote por link no Bubbly',
financeiro:'Financeiro do mês no Bubbly, com ganhos, despesas e o que falta receber',
despesas:'Despesas fixas do mês no Bubbly',
'servicos-mes':'Gráfico de quanto cada serviço rendeu no mês no Bubbly'
};
export const R={ag:['agendamento-online','Ver o agendamento online'],le:['lembretes','Ver os lembretes'],pg:['sinal-e-pacotes','Ver sinal e pacotes'],fi:['financeiro-e-estoque','Ver financeiro e estoque']};

const PROS={
unhas:{m:'franja',n:'Unhas',who:'Manicure, pedicure e nail designer',resumo:'Manutenção na data certa, sinal da fibra e pacote de pé e mão.',scene:'unhas',
 h:'Sua mão ocupada. Sua agenda cheia.',s:'O Bubbly lembra cada cliente pelo seu WhatsApp, entende a resposta e mostra quem está na hora da manutenção.',
 lit:'Uma mão da cliente na mesa, a luva na sua e o celular tocando do lado. Com o Bubbly, o link mostra os horários livres, a mensagem sai sozinha e a agenda anota quem confirmou. *Você não larga a lixa.*',
 dt:'Uma terça na sua mesa',
 day:[['08:10','A Graziela confirmou antes do primeiro café',wa('Oi, Graziela! Seu horário é hoje às 14:00. Pode confirmar?','>pode contar comigo 💅')+tag('✓ Confirmado')],
 ['10:30','Alguém marcou pelo seu link',ev('v','Júlia Andrade','sex. às 9:00 · Esmaltação em gel','Novo')+'<p>Entrou pelo seu link de agendamento</p>'],
 ['13:40','A Iara não vem. A vaga já está pronta para divulgar','<p>Horários livres hoje</p>'+chips('09:00','*15:30','17:30')],
 ['16:20','O sinal da fibra caiu',ev('v','Fabiana Luz','11:00–13:30 · Fibra de vidro','✓ Confirmado','R$ 190')+sinal('R$ 57','R$ 133')],
 ['19:00','Hora de chamar quem precisa de manutenção',list(ret('Nayara Cruz','Gel · passou 6 dias'),ret('Raquel Assis','Manutenção · vence hoje'))],
 ['22:20','Marcaram um horário enquanto você jantava',ev('v','Lívia Prado','qui. às 15:30 · Banho de gel','Novo')+'<p>O seu link continua aberto</p>'],
 ['23:47','Mais uma confirmada. Você já dormia',wa('Oi, Ana! Seu horário é amanhã às 10:00. Pode confirmar?','>tô lá sim 👍')+tag('✓ Confirmado')]],
 note:['11h Fabiana (ligar!)','<s>14h Graziela</s> 15h?','Fabi pagou sinal??','Iara confirmou?','comprar top coat'],baloes:[['Sinal pago','Fabiana, R$ 57'],['Confirmada','Graziela, 14:00'],['Pacote 2 de 4','Pé e mão']],
 cards:[['A manutenção volta na data certa','Diga de quantos em quantos dias cada serviço volta. O Bubbly mostra quem chamar e já sugere o horário.','le','retorno'],
 ['Peça o sinal antes da fibra','Peça o sinal pelo seu Mercado Pago ou pela sua chave Pix. O que falta aparece no dia do atendimento.','pg','sinal'],
 ['Pacote de pé e mão sem cartelinha','Venda quatro sessões por um link e deixe o horário fixo marcado. O saldo desce sozinho a cada visita.','pg','pacote'],
 ['O top coat não acaba de surpresa','Registre o que chegou e o que cada serviço usa. Ao concluir com os produtos usados, o estoque baixa e o que passou do mínimo aparece para repor.','fi','estoque']],end:'Lixa na mão. Agenda em dia.'},
cabelo:{m:'cachos',n:'Cabelo',who:'Cabeleireiro, colorista e trancista',resumo:'Horário longo reservado, sinal antes da química e estoque da coloração.',scene:'cabelo',
 h:'Mecha leva horas. Agenda leva zero.',s:'O Bubbly cuida das mensagens enquanto a cor age, guarda os horários longos e cobra o sinal antes de você separar o descolorante.',
 lit:'Coloração não espera, trança não pausa e a cadeira do lado também quer atenção. O Bubbly manda o lembrete, entende o "vou atrasar dez minutos" e avisa você na hora. *O tempo da química continua sendo só da química.*',
 dt:'Um sábado de cadeira cheia',
 day:[['07:30','Seu dia chega pronto no celular',list(row('6 clientes hoje','A primeira às 8:00'),row('Sol e 27 graus','Previsão para hoje'))],
 ['09:15','A Gabi vai atrasar e você já sabe',wa('>vou chegar uns 10 min depois')+tag('Atraso: a conversa fica com você',1)],
 ['10:30','Mecha marcada com três horas de folga',ev('a','Fernanda Rocha','10:30–13:30 · Mechas','✓ Confirmado','R$ 380')+sinal('R$ 114','R$ 266')],
 ['15:30','O tonalizante baixou do estoque',prod('Tonalizante','Uso no salão','• 2 un.',1)+prod('Pó descolorante','Uso no salão','• 5 un.')],
 ['20:00','O caixa fechou sem caderno',`<p class="val">R$ 1.240</p><p>Recebido hoje e o que ainda falta entrar</p>`],
 ['22:35','Um corte marcado com o salão fechado',ev('r','Patrícia Nunes','ter. às 11:00 · Corte','Novo')+'<p>O seu link continua aberto</p>'],
 ['23:50','Mais uma confirmada. Você já dormia',wa('Oi, Tereza! Seu horário é segunda às 9:00. Pode confirmar?','>confirmado, até segunda!')+tag('✓ Confirmado')]],
 note:['Fernanda mechas 10h30','<s>Gabi 13h30</s> atrasou','quanto foi o tubo?','Lu escova 2/4??','ligar p/ Helena'],baloes:[['Sinal pago','Fernanda, R$ 114'],['Confirmada','Gabriela, 13:30'],['Pacote 2 de 4','Escova']],
 cards:[['Três horas reservadas com três toques','Cada serviço tem a sua duração e o seu valor. Vários no mesmo horário somam sozinhos.','ag','novo'],
 ['Horário longo pede compromisso','O sinal ajuda a segurar a tarde inteira. Se a cliente faltar, ele pode ficar com você, pela regra que você escolher.','pg','sinal'],
 ['Pacote de escova que se controla','Cada visita desconta uma sessão. Você e a cliente sabem quantas faltam.','pg','pacote'],
 ['A receita de cada coloração','Cadastre a receita do serviço. Ao concluir com os produtos usados, cada um sai do estoque.','fi','estoque']],end:'A cor age. O Bubbly também.'},
cilios:{m:'gatinho',n:'Cílios e sobrancelhas',who:'Lash, design e micropigmentação',resumo:'Quem volta em 15 dias, seu link na bio e sinal da micropigmentação.',scene:'cilios',
 h:'Fio a fio. Sem perder um horário.',s:'Enquanto a cliente descansa de olhos fechados, o Bubbly confirma a próxima e mostra quem está na semana da manutenção.',
 lit:'Duas horas de olhos fechados na maca e as suas mãos presas na pinça. Ninguém devia ter que escolher entre o fio perfeito e a resposta no WhatsApp. O Bubbly responde a confirmação e deixa na sua mão *só o que precisa de você.*',
 dt:'Uma quinta na sua maca',
 day:[['09:00','Volume russo, com a próxima já confirmada',wa('Oi, Gisele! Seu horário é hoje às 13:30. Está de pé?','>tô a caminho')+tag('✓ Confirmado')],
 ['11:10','Manutenção na lista da semana',list(ret('Marina Sena','Volume russo · passou 6 dias'),ret('Paula Viana','Fio a fio · passou 4 dias'))],
 ['14:00','Duas clientes novas pelo link',ev('r','Bruna','sáb. às 10:00 · Design','Novo')+ev('v','Sol','sex. às 13:00 · Volume russo','Novo')],
 ['17:45','Micropigmentação com sinal pago',ev('a','Fernanda Guedes','10:30–13:00 · Micro','✓ Confirmado','R$ 450')+sinal('R$ 135','R$ 315')],
 ['22:10','Marcaram um design enquanto você jantava',ev('r','Helena Dias','ter. às 9:30 · Design','Novo')+'<p>O seu link continua aberto</p>'],
 ['23:47','A resposta chegou. Você já dormia',wa('Oi, Camila! Seu horário é amanhã às 11:00. Pode confirmar?','>consigo sim, até amanhã!')+tag('✓ Confirmado')]],
 note:['Gisele 13h30 ok?','<s>Hanna</s> remarcar','15 dias da Marina?','Fernanda sinal 135','cola nova!!'],baloes:[['Sinal pago','Fernanda, R$ 135'],['Confirmada','Gisele, 13:30'],['Pacote 2 de 4','Design']],
 cards:[['Quinze dias passam rápido','Cada técnica tem o seu prazo de volta. O Bubbly mostra quem chamar na semana certa.','le','retorno'],
 ['Seu link no lugar do "tem horário?"','Ela escolhe o serviço, o dia e a hora. Você pode aprovar antes ou deixar entrar direto.','ag','link'],
 ['Micropigmentação com hora garantida','O sinal vai junto com o pedido e o saldo fica anotado até o dia.','pg','sinal'],
 ['A cola não acaba no meio da aplicação','Avise o mínimo de cada produto e veja o que está baixo antes de abrir o dia.','fi','estoque']],end:'Olhar pronto. Próxima também.'},
estetica:{m:'rabo',n:'Estética e bem-estar',who:'Facial, corporal, depilação, massagem e podologia',resumo:'Pacote com horário fixo e lembrete que respeita a noite.',scene:'estetica',
 h:'Silêncio na sala. Agenda em movimento.',s:'Pacotes, horário fixo e lembretes para quem atende por sessão. O celular fica no silencioso e nada se perde.',
 lit:'Luz baixa, música calma e uma pessoa que veio para descansar. Seu celular não precisa vibrar na bancada. O Bubbly marca a próxima sessão do pacote, avisa quem vem amanhã e *guarda o que ficou combinado.*',
 dt:'Uma quarta sem interrupção',
 day:[['08:00','A 3ª de 4 sessões, no horário de sempre',list(row('Drenagem da Rosa','Toda quarta às 8:00'))+'<div style="height:14px"></div>'+dots(2,4)],
 ['10:15','Pacote vendido por link',`<p class="val">R$ 420</p><p>4 sessões de drenagem, pagas pelo Mercado Pago</p>`],
 ['13:00','Pediu para trocar de dia',wa('>posso ir na quinta?')+tag('Quer remarcar, você decide',1)],
 ['16:30','Um compromisso seu bloqueou a agenda',ev('g','Consulta médica','17:00 · do Google Agenda','Ocupado')],
 ['18:40','A semana que vem já está quase cheia','<p>Horários livres na semana que vem</p>'+chips('-Seg','-Ter','*Qua 14:00','-Qui','*Sex 9:00')],
 ['21:45','Uma limpeza de pele marcada à noite',ev('g','Cláudia Reis','sex. às 9:00 · Limpeza de pele','Novo')+'<p>O seu link continua aberto</p>'],
 ['23:30','A resposta chegou. Você já descansava',wa('Oi, Vera! Seu horário é amanhã às 14:00. Pode confirmar?','>pode confirmar, estarei aí')+tag('✓ Confirmado')]],
 note:['Rosa sessão 2 ou 3?','<s>qua 13h</s> quinta','pacote 4x pago?','sex 9h vaga','repor cera'],baloes:[['Sinal pago','Fátima, R$ 45'],['Confirmada','Glória, 13:30'],['Pacote 2 de 4','Drenagem']],
 cards:[['Quatro sessões, um horário só','Venda o pacote, escolha o dia fixo e o Bubbly mantém as próximas semanas marcadas na sua agenda.','pg','pacote'],
 ['Lembrete com hora de silêncio','Você escolhe quantas horas antes cada aviso sai. Das 21h às 6h os lembretes não saem: ficam para as 6h.','le','mensagem'],
 ['Cancelou? O valor vira crédito','Você define a regra de cancelamento. O extrato mostra sinal, crédito e devolução, sem conta de cabeça.','pg','extrato'],
 ['O link certo para quem indica','Mande seu link de agendamento. Quem chega escolhe o dia e um horário livre pelo celular, sem instalar nada.','ag','link']],end:'Cuide de quem veio. A gente chama quem vem.'},
barbearia:{m:'topete',n:'Barbearia',who:'Barbeiros e barbearias',resumo:'A vaga que abriu, pacote de cortes e o caixa do dia.',scene:'barbearia',
 h:'Cadeira cheia. Agenda sem furo.',s:'O Bubbly lembra o cliente pelo seu WhatsApp, entende a resposta e mostra quem está na hora de voltar para o corte.',
 lit:'Máquina ligada, navalha na mão e o telefone tocando no balcão. O Bubbly confirma o das seis, avisa você quando o das sete diz que vai atrasar e mostra a vaga que abriu. Você só levanta a cabeça para chamar o próximo.',
 dt:'Uma sexta de cadeira cheia',
 day:[['09:00','O Léo confirmou do jeito dele',wa('Fala, Léo! Hoje às 18:00, corte e barba. Confirma?','>fechou, tô lá 👊')+tag('Confirmado')],
 ['12:20','Furou? A vaga já está pronta para o status','<p>Horários livres hoje</p>'+chips('10:30','*13:00','17:30')],['15:00','Pacote de quatro cortes vendido',`<p class="val">R$ 140</p>`+dots(1,4)],
 ['17:50','O Gui vai atrasar',wa('>chego em 10 min')+tag('Atraso: a conversa fica com você',1)],['20:30','Quem está na hora de voltar',list(ret('Matheus','Degradê há 15 dias'),ret('Caio','Barba há 12 dias'))],
 ['22:15','Horário marcado com a porta fechada',ev('v','Rafael Torres','sáb. às 10:30 · Corte e barba','Novo')+'<p>O seu link continua aberto</p>'],
 ['23:47','Mais um confirmado. Você já dormia',wa('Fala, Dudu! Amanhã às 11:00, degradê. Confirma?','>tô dentro, até amanhã')+tag('✓ Confirmado')]],
 note:['Felipe 10h30?','<s>Gu 14h</s>','pacote do Caio 2/4?','13h vaga','lâmina acabou'],baloes:[['Sinal pago','Felipe, R$ 21'],['Confirmado','Gustavo, 14:00'],['Pacote 2 de 4','Cortes']],
 cards:[['A volta do corte','Diga de quanto em quanto tempo cada serviço volta e veja quem chamar hoje.','le'],
 ['Pacote sem cartão furado','Quatro cortes, um link de pagamento e o saldo na ficha do cliente.','pg'],
 ['O link na bio marca por você','O cliente escolhe o serviço e a hora. Você vê o nome na agenda.','ag'],
 ['Caixa do dia sem calculadora','O recebido e o que ainda falta entrar aparecem no topo da agenda. As despesas ficam no Financeiro.','fi']],end:'Navalha na mão. Próximo na porta.',cenaTitulo:'Dia normal ou sexta à noite, a cadeira não para.'}
};
const FN={
'agendamento-online':{n:'Agendamento online',d:'O cliente marca sozinho pelo seu link',h:'Seu link marca enquanto você atende.',s:'O cliente abre, escolhe e confirma pelo celular. Não instala nada e não cria senha.',
 capa:'link',
 st:[['Escolhe o serviço','Com o valor e o tempo que você cadastrou. Só aparece o que você quiser mostrar.','link-servicos'],
 ['Vê só o que está livre','Pausas, bloqueios e compromissos do Google já saem da lista. Não achou horário? Entra na lista de espera.','link'],
 ['Confirma pelo WhatsApp','Chega um código no número dele. Da próxima vez, o celular já é reconhecido.','link-codigo'],
 ['Pronto, horário marcado','O cliente vê a confirmação e o horário cai na sua agenda, direto ou depois do seu ok. Com o Mercado Pago conectado, o sinal pode ser pago ali mesmo.','link-pronto']],
 f:[['Agenda aberta por 7, 14 ou 30 dias','Você decide até onde o cliente enxerga.'],['Lista de espera','Quem não achou horário deixa os dias e turnos que servem.'],['Repetir em um toque','Quem já veio vê o próprio histórico e marca o mesmo serviço.']],end:'Coloque o link na bio.'},
lembretes:{n:'Lembretes no WhatsApp',d:'Avisa, entende a resposta e anota',h:'Ele responde do jeito dele. A agenda entende.',s:'Dois avisos antes de cada horário, pelo seu número, com o texto que você escolher.',
 capa:'confirmacoes',
 st:[['O aviso sai do seu número','Com nome, dia e hora. Você decide a antecedência e edita o texto.','mensagem'],
 ['O cliente responde como quiser','Gíria, emoji ou a frase inteira.',{zap:[['in','Oi, Carla! Passando para lembrar do seu horário de Esmaltação em gel amanhã às 14:00 😊 Pode me confirmar?','14:00'],['out','pode contar comigo! 💜','14:06']]}],
 ['O Bubbly lê e responde','Quando tem certeza, confirma sozinho. Na dúvida, a conversa fica para você.',{zap:[['in','Oi, Carla! Passando para lembrar do seu horário de Esmaltação em gel amanhã às 14:00 😊 Pode me confirmar?','14:00'],['out','pode contar comigo! 💜','14:06'],['in','Prontinho! Seu horário de amanhã às 14:00 está confirmado.','14:06']]}],
 ['Sua agenda muda','E você recebe um aviso. Cancelar e remarcar sempre passam por você.','confirmacoes']],
 f:[['Silêncio das 21h às 6h','Lembretes e respostas automáticas esperam até as 6h.'],['Quem não respondeu aparece','Você recebe um aviso e vê quem ainda não confirmou.'],['SAIR funciona','Quem não quer receber responde SAIR e o Bubbly para.']],end:'Menos mensagem. Mais resposta.'},
'sinal-e-pacotes':{n:'Sinal e pacotes',d:'Receba antes e controle as sessões',h:'Reservou? O sinal já caiu.',s:'Peça o sinal, venda pacotes por link e acompanhe o saldo de cada cliente num extrato só.',
 capa:'vender-pacote',
 st:[['Peça o sinal ao agendar','Pelo seu Mercado Pago ou pela sua chave Pix.','pedir-sinal'],
 ['O pagamento aparece sozinho','Pelo Mercado Pago, o horário muda para sinal pago sem você conferir extrato.','sinal'],
 ['Venda o pacote por link','A pessoa paga pelo Mercado Pago e as sessões entram na ficha dela.','vender-pacote'],
 ['O saldo desce a cada visita','Cancelou? Vira crédito ou devolução, conforme a sua regra.','extrato']],
 f:[['Horário fixo','As sessões do pacote ficam marcadas no mesmo dia e hora.'],['Extrato que não se apaga','Sinal, crédito, devolução e pacote no mesmo lugar.'],['O dinheiro vai para você','Cai na sua conta do Mercado Pago ou na sua chave Pix. O Bubbly não guarda o dinheiro.']],end:'Horário reservado. Valor garantido.'},
'financeiro-e-estoque':{n:'Financeiro e estoque',d:'O que entrou, o que saiu e o que falta',h:'O mês inteiro cabe na palma da mão.',s:'Cada atendimento concluído já entra na conta. Você só lança o que gastou.',
 capa:'financeiro',
 st:[['Veja o mês','O que entrou, o que saiu e o que ainda falta receber.','financeiro'],
 ['Separe as despesas','Marque "Repetir todo mês" e a despesa fixa entra sozinha.','despesas'],
 ['Descubra o que mais rende','O gráfico mostra quanto cada serviço rendeu no mês.','servicos-mes'],
 ['Reponha antes de faltar','Conclua com os produtos usados e cada um sai do estoque.','estoque']],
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
