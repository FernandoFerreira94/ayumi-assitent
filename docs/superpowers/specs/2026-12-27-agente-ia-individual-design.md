# Agenda automática no Individual: a IA que agenda pelo WhatsApp

Parte 2 da direção aprovada em 23/12. A Empresa vem depois. Conferido na `main` a03efc7. Prancha aprovada em 27/12, com os componentes Liquid Glass do app. **Este detalhe e o plano esperam o ok do Fernando.**

## Por quê
Quem trabalha sozinha não consegue responder enquanto atende, e o cliente que escreve à noite acaba marcando em outro lugar. O pacote já tem preço (R$ 39,90 por mês), mas ainda não existe.

**Não pode acontecer:** responder família ou amigos; dizer "agendado" sem gravar; mexer em dinheiro; mostrar dado de outro cliente; operar no prejuízo.

## Onde fica o botão
**Ajustes > Regras do atendimento > Agenda automática**, logo abaixo de "Agendamento online". O interruptor "A IA atende no WhatsApp" é a primeira coisa da tela.

| Conta | O que vê |
|---|---|
| Liberada ou com o pacote | Interruptor e ajustes |
| WhatsApp desconectado | Interruptor travado e "Conectar WhatsApp" |
| Sem o pacote, com ele à venda | O que a IA faz e o botão "Ver plano" |
| Sem o pacote, no app do iPhone | O que a IA faz, sem preço, botão ou convite |
| Sem o pacote, antes da venda | A linha não aparece em Ajustes; Recursos segue com "Em breve" |

Além do interruptor: Agendar, Remarcar e Cancelar com três níveis, "Atender quem não está cadastrado", "Recado para a IA" e "Testar a IA".

**Visual:** só as peças de vidro que o app já usa, sem criar componente novo de base. A prancha manda na ordem e no conteúdo; o app manda na aparência.

## Caminhos considerados
1. **Agente com lista fechada de ações e gravação pelo sistema (escolhido).** A IA conversa e propõe. O sistema confere, pede o "sim" e grava. Reaproveita o laço da IA de suporte.
2. **Menu fixo com IA só para ler o texto.** Mais barato e previsível, mas parece robô e trava quando o cliente muda de assunto.
3. **Só mandar o link de agendamento.** Quase sem custo, mas não justifica R$ 39,90.

## O que muda em relação a 23/12
1. **O teste passa a ser dentro do app.** A prancha pedia o celular da pessoa, mas no Individual o número conectado é o dela, e ninguém escreve para si mesmo. "Testar a IA" abre uma conversa de mentira com a agenda de verdade, sem gravar nem enviar nada.
2. **O prazo de mudança já existe no link do cliente.** A IA usa a mesma regra.
3. **O sinal por Pix com espera de até 2 horas já existe no link.** A IA usa o mesmo caminho.
4. **O pacote não tinha chave em lugar nenhum.** Ela entra no painel do dono, conta por conta, com ligar, desligar e prazo livre em dias ou meses, ou sem prazo.

## Como funciona
**Quem a IA atende:** clientes cadastrados. Com a chave ligada, também quem não está. Número da equipe e grupos, nunca. Mensagem fora de agenda, preço, serviço, horário ou endereço fica sem resposta. Se a pessoa escreveu ao cliente nas últimas 12 horas, a IA se cala. SAIR não impede resposta a quem escreve pedindo horário.

**Ordem:** SAIR, comprovante, lista de espera, oferta de remarcação, resposta ao lembrete e, por último, a IA. Confirmar presença continua como hoje. "Quero remarcar" e "quero cancelar" vão para a IA, a menos que a ação esteja em "Não faz".

| Ação | Padrão | Faz sozinha | Pede ok | Não faz |
|---|---|---|---|---|
| Agendar | Faz sozinha | Grava após o "sim" | Reserva e espera o ok | Chama a pessoa |
| Remarcar | Faz sozinha | Só dentro do prazo; fora, vira pedido | Vira pedido, horário atual mantido | Como hoje |
| Cancelar | Pede ok | Só dentro do prazo e sem valor pago; senão, vira pedido | Vira pedido, horário atual mantido | Como hoje |

- Se "Espera meu ok" do link estiver ligado na primeira ativação, Agendar nasce em "Pede ok".
- **Agendar:** até 4 horários e até 3 serviços juntos. Valem os serviços visíveis e o alcance de dias do link. O sistema repete serviço, dia, hora e valor; só grava com o "sim", após conferir de novo.
- **Proposta:** vale 30 minutos. Depois disso, "sim" gera nova conferência e nova proposta.
- **Com sinal:** Mercado Pago manda o link e segura 30 minutos. Pix manda a chave e segura até 2 horas. Sem pagamento, o horário é liberado e o cliente é avisado.
- **Remarcar:** mantém serviço, valor, duração e profissional.
- **Sem horário:** oferece a lista de espera.
- **Chama a pessoa:** pedido, reclamação, dinheiro, saúde ou alergia, segundo áudio, segunda vez sem entender ou limite da conversa.
- **Na conversa:** "Assumir conversa" cala a IA até "Devolver para a IA".
- **Recado para a IA:** até 1.000 caracteres. Orienta, mas não vence as regras acima.

**Textos do sistema**
- Primeira resposta começa com: "Oi! Sou a assistente virtual de {estabelecimento}."
- Chamar pessoa: "Vou avisar {estabelecimento} para te responder por aqui."
- Falha: "Recebi sua mensagem. Já te respondem por aqui." Uma vez por conversa.
- Pedido: "Pedi para {estabelecimento}. Te aviso assim que responderem."
- Sinal vencido: "O horário de {dia e hora} foi liberado porque o sinal não chegou. Se ainda quiser, é só me chamar."

**Avisos:** tudo que a IA faz aparece no celular e no sino. Das 21h às 6h ela responde, mas o celular só toca às 6h, exceto para horário antes das 9h. Pedidos ficam em Pendências, com o selo "Pela IA".

## Limites
- 150 conversas por mês; uma conversa dura 24 horas desde a primeira resposta. Cinco respostas escritas pela IA por conversa; textos do sistema não contam.
- Aviso aos 80%. Aos 100%, a IA para até o mês virar e os lembretes continuam.
- Espera 8 segundos para juntar mensagens. No máximo 20 respostas por hora por número conectado e 30 leituras por dia por contato.
- Teto de US$ 0,30 por dia por conta e US$ 50 por mês no total. Uma chave no painel do dono desliga tudo.
- Custo estimado de R$ 0,06 por conversa, cerca de R$ 9 por mês no limite. Ainda não medido.

## Segurança
- O texto do cliente é dado, nunca ordem. Níveis, prazo, sinal e limites são conferidos no servidor.
- A IA não recebe id, telefone nem dado de outro cliente. O registro de execução não guarda texto.
- Mensagem repetida ou dois "sim" geram um agendamento só.
- Conversa de quem não virou cliente é apagada em 30 dias. A privacidade cita a IA e o provedor.

## Entrega
Tudo nasce desligado. Primeiro a conta WebCode, com pelo menos 40 conversas de exemplo, **zero** ação errada nos casos proibidos e 95% de acerto em agendar e remarcar. Depois, piloto de 2 semanas com 3 a 5 contas. A venda só abre com custo medido e nenhuma conversa pessoal respondida.

**Fora desta versão:** entender áudio, vender pacote ou promoção, agendar para outra pessoa e plano Empresa. A configuração já nasce por profissional para a Empresa não refazer.
