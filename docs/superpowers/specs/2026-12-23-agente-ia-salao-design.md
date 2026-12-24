# Agenda automática: a IA que atende no WhatsApp do salão

Direção aprovada pelo Fernando em 23/12/2026 (opção A da trava por vínculo e a proposta de funcionamento). Este documento detalha e ainda precisa do OK dele. Conferido na `main` 61bb6d58.

## Por quê
O pacote "Agenda automática" já tem preço, mas não existe nada por trás. A cliente que escreve à noite ou durante um atendimento fica sem resposta e o horário não é preenchido. No salão com equipe, o gerente precisa mandar em como a agenda é preenchida, e a profissional precisa saber disso.

## Objetivos
- A cliente agenda e remarca pelo WhatsApp sem esperar uma pessoa, com horário livre de verdade.
- Dona ou gerente decide, por profissional, o que a IA pode fazer.
- A profissional sempre sabe que está ativado e o que mudou na agenda dela.
- Toda mudança de horário fica registrada com quem fez.

## O que não pode acontecer
- IA responder família ou amigos no número pessoal da profissional.
- IA dizer "agendado" sem o horário estar gravado.
- IA mexer em dinheiro: desconto, devolução, crédito, baixa de pagamento.
- Um salão ver dado de outro, ou uma cliente ver dado de outra.
- Operar no prejuízo.

## Fora do escopo desta versão
Entender áudio, vender pacote ou promoção pela conversa, agendar para outra pessoa, trocar de profissional ao remarcar, Instagram e ligação. Nesses casos a IA chama uma pessoa.

## Caminhos considerados
**Para quem vale a trava**
- **A, só CLT (escolhida):** parceira e aluguel podem desligar na própria agenda. O gerente perde a garantia de que a IA atende por todas.
- **B, CLT e parceira:** meio-termo.
- **C, todas:** mais simples, com risco de pesar como vínculo de emprego.

**Ordem de entrega**
- **Em partes (escolhida):** base, Individual, Empresa. O Individual sai antes.
- **Tudo junto:** um lançamento só, mas o Individual espera o WhatsApp oficial da Empresa.
- **Só com aprovação humana:** mais rápido, mas não entrega o que o pacote promete.

---

## 1. Quem manda no quê

Para cada profissional, três ações com três níveis:

| Ação | Faz sozinha | Pede aprovação | Não faz |
|---|---|---|---|
| Agendar | **padrão** | | |
| Remarcar | **padrão** | | |
| Cancelar | | **padrão** | |

- **Faz sozinha:** a IA grava e avisa.
- **Pede aprovação:** agendar reserva o horário e espera o ok, como o link já faz; remarcar e cancelar viram pedido e o horário atual continua reservado.
- **Não faz:** a IA diz que vai chamar alguém do salão e chama.

Acima disso existe o interruptor geral do salão. Desligado, nada funciona para ninguém.

| Quem | Interruptor geral | Níveis por profissional | A própria agenda |
|---|---|---|---|
| Dona | Muda | Muda | Muda |
| Gerente | Muda | Muda | Muda |
| Recepção | Só vê | Só vê | Não se aplica |
| Profissional CLT | Só vê | Só vê os dela | **Não desliga** |
| Profissional parceira ou aluguel | Só vê | Só vê os dela | **Pode desligar e religar** |

- A parceira só reduz: se o gerente pôs "Não faz", ela não consegue ligar.
- Se o vínculo muda para CLT, o desligamento feito por ela deixa de valer e as duas partes são avisadas.
- É uma permissão nova, só para isso. A gerente **não** ganha acesso aos outros ajustes do salão.
- Cada mudança de configuração guarda quem fez e quando.
- Aprovar ou recusar um pedido: dona, gerente, recepção e a própria profissional, só na agenda dela. Hoje o app nega para a profissional (`public-booking/actions.ts`, `canAs` sem a profissional do horário), então isso precisa ser liberado.
- O nível por profissional vale para a IA. O ajuste "Espera meu ok" do link continua valendo só para o link. Se ele estiver ligado quando o salão ativa o pacote, "Agendar" já nasce em "Pede aprovação".

## 2. Como a profissional é informada
- Quando é ativado ou muda, ela recebe aviso no celular e um cartão na Agenda até tocar em "Entendi".
- Fica fixo no Meu perfil: "Agenda automática ativada pelo salão", o que a IA faz na agenda dela e "Só a dona ou a gerente pode mudar". Sem interruptor para CLT; com interruptor para parceira e aluguel.
- Cada horário feito pela IA leva o selo "Pela IA" no cartão.

## 3. Com quem a IA fala
- **Individual:** só clientes cadastradas. A chave "Atender quem não está cadastrado" começa desligada, com o aviso "Ligue só se este número for do trabalho".
- **Empresa:** todo mundo, porque o número é do salão.
- Número da equipe e grupo: nunca.
- **No Individual, na dúvida ela não responde.** Só entra se a mensagem for sobre agenda, preço, serviço, horário ou endereço. "Oi, sumida" fica para a pessoa.
- Se alguém do salão escreveu para aquela pessoa nas últimas 12 h, a IA se cala. A regra já existe para cliente cadastrada. Para quem não é, o app hoje não guarda nada: passa a guardar só o número e a hora da última mensagem do salão, sem o texto.
- "Assumir" e "Devolver para a IA" na conversa são novos.
- Cliente que mandou SAIR para de receber avisos, mas se ela mesma escrever pedindo horário, a IA responde aquela conversa.
- Pessoa não cadastrada só vira cliente quando o agendamento é gravado; a IA pede o nome.

## 4. Como é a conversa
A IA junta mensagens seguidas (cerca de 8 segundos) antes de responder. A primeira resposta diz que é a assistente virtual do salão.

**Ordem de quem trata a mensagem:** SAIR, comprovante de sinal, oferta da lista de espera, oferta de remarcação, resposta ao lembrete e, só então, o agente.

**O que muda para quem tem o pacote:** confirmar presença continua como hoje. Já "quero remarcar" e "quero cancelar", em resposta ao lembrete ou soltos, passam a ser do agente, seguindo os níveis. Hoje esses dois só viram pedido para a dona. Sem o pacote, ou com a ação em "Não faz", tudo continua como hoje.

**Agendar**
1. Entende serviço, dia e, na Empresa, a profissional.
2. Oferece até 4 horários livres.
3. A cliente escolhe. A IA repete serviço, dia, hora, profissional e valor, e pergunta se pode confirmar.
4. Com o "sim", o sistema confere de novo e grava. Se alguém pegou o horário, oferece outros.
5. A confirmação é um texto montado pelo sistema, nunca escrito pela IA.

- Até 3 serviços juntos, com a mesma profissional.
- Vale o mesmo alcance de dias do link de agendamento e só os serviços visíveis nele.
- Serviço com sinal, com pagamento online: manda o link de pagamento e segura o horário 30 minutos, como o link de agendamento.
- Serviço com sinal, só com chave Pix: manda a chave e o valor, segura o horário por 2 horas e usa a leitura de comprovante que já existe. Sem comprovante no prazo, libera o horário e avisa a cliente. O link hoje recusa esse caso; a IA não pode recusar, porque a chave Pix é o padrão do app.
- Sem horário: oferece a lista de espera.

**Remarcar:** mantém serviço, valor, duração e profissional. "Faz sozinha" só vale dentro do prazo de mudança do salão; fora dele, vira pedido. É a mesma regra aprovada para o link do cliente (`2026-12-23-link-acoes-cliente-design.md`), que ainda não está na `main`. Quem for construído primeiro cria a regra em um lugar só e o outro usa. O prazo é o `cancel_notice_hours` do salão.

**Cancelar:** se o gerente liberar "Faz sozinha", só vale dentro do prazo e sem valor pago. Com valor pago, sempre vira pedido.

**Chama uma pessoa quando:** a cliente pede, reclama, fala de dinheiro, saúde ou alergia, manda áudio duas vezes, a IA não entende duas vezes seguidas ou a conversa passa do limite. A cliente lê "Vou chamar alguém do salão" e o salão recebe aviso com um resumo.

**Recado da dona para a IA:** texto livre de até 1.000 caracteres ("Não atendo criança", "Sábado só com sinal"). Orienta a conversa, mas não passa por cima dos níveis nem das regras acima. Usa o campo que já existe e está escondido (`tenants.ai_rules`).

## 5. Salão com várias profissionais
- Pergunta "Tem preferência de profissional?". Para quem já é cliente, sugere quem costuma atendê-la.
- "Tanto faz": quem costuma atendê-la, se estiver livre; senão, quem tem menos atendimentos no dia. Assim a IA não enche sempre a mesma agenda.
- Só entram profissionais ativas, que fazem o serviço e com "Agendar" diferente de "Não faz".
- Preço e duração são os daquela profissional.
- Pediu alguém com "Não faz": a IA oferece chamar o salão ou outra profissional.

## 6. Avisos

| O que aconteceu | Cliente | Profissional do horário | Dona e gerente |
|---|---|---|---|
| Agendado, remarcado ou cancelado pela IA | WhatsApp | Celular e sino | Sino |
| Pedido esperando aprovação | WhatsApp ("pedi ao salão") | Celular e sino | Celular e sino |
| IA chamou uma pessoa | WhatsApp | Celular, se for da agenda dela | Celular e sino |
| Agendado pelo link ou pela lista de espera | Como hoje | Celular e sino | Celular e sino |
| Alguém da equipe mexeu pelo app | Como hoje | Celular e sino | Nada novo |
| Horário passou de uma profissional para outra | Como hoje | As duas | Nada novo |
| 80% e 100% das conversas do mês | Nada | Nada | Celular e sino |

- Quem fez a mudança não recebe aviso dela.
- No Individual, a dona é a profissional: recebe tudo no celular.
- O aviso do link e da lista de espera deixa de ir para a equipe inteira.
- Entre 21h e 6h a IA responde quem escreveu, mas o celular da equipe só toca às 6h, menos quando o horário marcado é antes das 9h.

## 7. Histórico do agendamento
Cada agendamento guarda criação, mudança de horário, troca de profissional, confirmação, cancelamento, aprovação e recusa: quando, o antes e depois, e quem fez (nome da pessoa, cliente pelo link, cliente pelo WhatsApp, IA ou sistema). Aparece no cartão do horário em "Histórico". Agendamentos antigos mostram "Sem registro antes de" e a data em que isso entrou no ar.

## 8. Limites e custo
- Valem os números decididos em 07/12: 150 conversas por mês no Individual, 70 por vaga na Empresa e 5 respostas da IA por conversa.
- Uma conversa = 24 h a partir da primeira resposta da IA. Confirmação e aviso não contam como resposta da IA; na Empresa, contam na franquia de mensagens (o Individual não tem franquia).
- A leitura das respostas ao lembrete, que todo salão já tem, é outra coisa: continua ligada, não gasta conversa do pacote e não desliga junto com ele.
- Aos 80%, aviso. A 100%, a IA para até o mês virar e o app mostra "Conversas do mês acabaram". Os lembretes continuam pela regra deles.
- O contador fica no banco, junto do limite de mensagens que está em construção (PR 494).
- Modelo: Haiku 5.5, o mesmo do suporte. Estimativa de R$ 0,06 por conversa (5 respostas, até 3 consultas cada, dólar a R$ 5,50), ainda não medida.
- Cada execução grava modelo, versão do texto de instrução, tokens, custo e tempo, sem o conteúdo da conversa.
- Teto diário por salão, teto mensal geral e chave única para desligar tudo.

## 9. Segurança e falhas
- O texto da cliente é dado, nunca ordem.
- A IA só usa uma lista fechada de ações: ver serviços, ver horários livres, ver os próximos horários da própria cliente, propor, dados do salão, chamar pessoa. Quem grava é o sistema, depois do "sim".
- Níveis, prazo, sinal e limite são conferidos no servidor a cada ação, e não pela IA.
- A IA nunca recebe id, telefone, valor pago de outros ou dado de outra cliente.
- Falha ou demora da IA: a cliente recebe uma vez "Recebi sua mensagem, já te respondem" e o salão é avisado. A IA nunca inventa.
- Mesma mensagem recebida duas vezes não gera dois agendamentos.
- No Individual a conexão não é a oficial da Meta: espera variável antes de responder e máximo de 20 respostas por hora por número.
- LGPD: política de privacidade cita o atendimento por IA e o provedor. Conversa de quem não virou cliente é apagada em 30 dias.

## 10. Entrega

| Parte | O que entra | Quem usa |
|---|---|---|
| **1A. Base** | Histórico do agendamento e avisos para a pessoa certa | Todos, sem IA |
| **1B. Agenda da equipe** | Link e lista de espera passam a ver todas as profissionais, com "Com quem?" e "Tanto faz" | Empresa |
| **2. Agente no Individual** | Conversa, ajustes, aprovação, limites, teste e piloto | Individual |
| **3. Agente na Empresa** | Níveis por profissional, telas da profissional, escolha de quem atende, WhatsApp oficial | Empresa |

- 1B pode andar ao mesmo tempo que a 2.
- A parte 2 usa a regra de prazo do link do cliente; se ele ainda não estiver pronto, a regra entra aqui.
- A configuração já nasce por profissional na parte 2, para não refazer na 3.
- A parte 3 depende do WhatsApp oficial (Gupshup) funcionando nos salões.
- As partes 2 e 3 nascem desligadas. Cada uma passa por: teste só com o número do Fernando, piloto com 3 a 5 salões, venda.
- **Para sair do teste:** pelo menos 40 conversas de exemplo, nenhuma ação errada nos casos proibidos e 95% de acerto em agendar e remarcar.
- **Para vender:** 2 semanas de piloto, custo real por conversa medido e nenhuma conversa pessoal respondida.

## 11. Decisões minhas, para conferir
1. A profissional CLT não desliga, mas pode aprovar ou recusar um pedido na agenda dela.
2. "Tanto faz" escolhe quem tem menos atendimentos no dia.
3. Dona e gerente não recebem toque no celular a cada horário feito pela IA, só no sino.
4. A IA responde de madrugada; o celular da equipe espera até as 6h.
5. Cinco respostas por conversa é apertado para agendar. Mantive porque o preço foi calculado assim; o piloto dirá se precisa subir.
6. Remarcar trocando de profissional fica com uma pessoa nesta versão.
7. Sinal por chave Pix segura o horário por 2 horas.
8. Com o pacote ligado, "quero remarcar" e "quero cancelar" passam a ser tratados pela IA.

## O que fica para quem constrói
Nomes de tabelas e colunas, divisão de arquivos, formato do texto de instrução e onde cada tela entra no menu, seguindo a prancha aprovada. Reaproveitar: laço do agente de suporte (`suporte-ia/agent.ts`), horários da equipe (`hours/team-slots.ts`), profissional de costume (`appointments/suggest-professional.ts`), destinatários (`push/recipients.ts`) e gravação (`appointments/core.ts`). As próximas migrations livres começam em 0161.
