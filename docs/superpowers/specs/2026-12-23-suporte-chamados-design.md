# Chamados com número no suporte

**Pedido (23/12):** registrar o que o cliente quer. Se der para resolver na hora, resolver. Se não der, abrir um chamado com número, que a pessoa acompanha pelo WhatsApp e dentro do sistema, com aviso nos dois quando terminar. Caminho 1 (chamado único) aprovado na thread em 23/12.

**Por quê:** hoje o pedido que a IA não resolve vira só um aviso para o dono. Não há lista, situação nem fim: a pessoa não sabe se foi ouvida e um pedido esquecido some.

## Objetivos
- Nenhum pedido passado para a equipe se perde: com a IA ligada, todo pedido que ela passa, e o comando de falar com uma pessoa, vira (ou entra em) um chamado.
- A pessoa sabe o número, a situação e o fim sem ter de cobrar.
- O dono vê num lugar só o que precisa dele, com o mais antigo no topo.

**Fora do escopo:** IA respondendo dentro do app; anexos e fotos; equipe com mais de um atendente; prazo prometido ao cliente; nota de satisfação; chamados entre o salão e as clientes dele.

**Seria um fracasso se:** a IA abrisse chamado para dúvida que o guia responde; chegassem dois chamados do mesmo assunto; uma profissional visse o pedido de cobrança da dona; o cliente recebesse aviso repetido.

## Hoje
- WhatsApp: `handoff` avisa o dono e cala a IA por 30 min. Vale para qualquer motivo.
- App: Ajuda e suporte é uma conversa única por salão (`support_messages`), sem assunto nem fim, vista por toda a equipe.
- As duas não se conhecem.

## Abordagens
1. **Chamado único (escolhida):** tabela própria, a mesma no WhatsApp, no app e no Admin. Ganha uma verdade só. Custa trocar a conversa atual do app.
2. Só WhatsApp e Admin: mais rápido, mas o cliente não vê nada no app.
3. Ferramenta de fora: pronta, mas com mensalidade, dados fora e separada do app.

## Situações

| Situação | Quem vê o quê | Entra quando | Sai quando |
| --- | --- | --- | --- |
| Aberto (`open`) | Admin: precisa de você | nasce, reabre, ou o cliente responde | equipe responde ou resolve |
| Em andamento (`in_progress`) | Admin: precisa de você | equipe responde ou marca | equipe pede informação ou resolve |
| Esperando você (`waiting`) | Admin: com o cliente | equipe envia pedindo informação | cliente responde (volta a Aberto) |
| Resolvido (`resolved`) | sai da fila | equipe resolve, sempre com um texto | cliente reabre em até 7 dias |

- Cliente respondeu num chamado Em andamento: continua Em andamento e o dono é avisado.
- `waiting` há 7 dias sem nenhuma mensagem da pessoa (nem no WhatsApp, em qualquer assunto): encerra sozinho, com aviso ("é só responder se ainda precisar"). Os 7 dias contam do que vier por último: o "Pedir informação" ou o envio da pergunta. Pergunta na fila, enviando ou que falhou não encerra (sem salão, nem a pulada por PARAR); com salão, a que falhou ou foi pulada só vale se foi lida no app, contando da leitura. A reabertura vale mais 7 dias.
- Passados 7 dias do resolvido, o "não deu certo" abre um chamado novo.
- "Deu certo" grava `confirmed_at` e encerra o assunto.

## No WhatsApp
**Abrir.** A IA tenta resolver com o guia. Se faltar algo essencial (o que aconteceu, em qual tela), faz **uma** pergunta. Depois sai por `handoff`, que ganha `title` (até 60 caracteres). O código, não o modelo, abre o chamado e escreve:

> Abri o chamado #1042: lembrete não está saindo. Te aviso por aqui quando tiver novidade 🫧

A primeira mensagem do chamado junta o que a pessoa escreveu nos últimos 30 minutos (até 5 mensagens), porque o problema costuma vir antes da resposta à pergunta. O resumo da IA fica visível só para o dono.

**Também abrem chamado:** o comando de falar com uma pessoa e a opção 6 do menu ("Quer falar com uma pessoa") e o código de e-mail bloqueado ("Confirmar a conta"). Sem título do modelo, vale um título padrão por motivo. Falha momentânea da IA (`fallback_humano`) **não** abre: segue o aviso de hoje, e a próxima mensagem tenta de novo.

**A IA cala só quando precisa.** Hoje todo `handoff` cala por 30 min.
- `pediu_pessoa`, `complicou`, `reclamacao`: chamado **e** 30 min de espera, como hoje.
- Os demais motivos: só o chamado. A IA continua atendendo outros assuntos.
- O dono escrever pelo celular continua calando por 12 h. Qualquer envio pelo Admin devolve a conversa para a Bubbly, para ela ouvir a resposta.

**Resposta que chega sem a IA** (calada, mídia, limite do dia ou IA desligada): se a pessoa tem chamado Esperando você, o código grava a mensagem no que foi perguntado por último, sem depender do modelo. Mídia entra como "[mandou uma foto, áudio ou arquivo]".

**Dono responde pelo celular:** se a pessoa tem um só chamado não resolvido, a mensagem entra nele e ele passa a Em andamento. Com mais de um, nada muda, porque não dá para saber de qual é. Resolver é sempre pelo Admin.

**Acompanhar.** No WhatsApp, "a pessoa" é o telefone: dona nenhuma vê ali chamados abertos por outro número. O contexto da IA recebe os chamados desse telefone (inclusive os abertos pelo app com ele): não resolvidos e resolvidos há até 7 dias (número, título, situação; no máximo 5). "Como está meu chamado?" é respondido dali, sem ferramenta e sem prometer prazo.

**Responder, confirmar, reabrir.** Ferramenta nova `atualizar_chamado { numero, acao: responder | confirmar | reabrir }`. O modelo só escolhe número e ação; o texto gravado é sempre a mensagem literal da pessoa. Número fora da lista do contexto é recusado no código.

**Sem repetição.** `handoff` aceita `chamado` (número) quando é o mesmo assunto de um aberto: entra nele. O código também junta sozinho se a pessoa já tem chamado não resolvido com o mesmo motivo aberto há menos de 10 minutos, e nunca passa de 3 não resolvidos por pessoa (o quarto entra no mais recente).

**Sem conta, ou com vários salões sem dizer qual:** funciona igual, preso ao telefone, só no WhatsApp. Quando a pessoa escolhe o salão ou confirma o e-mail, os chamados não resolvidos daquele telefone passam para o salão e aparecem no app.

**IA desligada no Admin:** o WhatsApp não abre chamado, mas os avisos dos chamados do app e do Admin continuam saindo, e a resposta a um Esperando você entra nele.

## No app (Ajustes > Ajuda e suporte)
- "Seus chamados": número, título, situação e bolinha de novidade. Não resolvidos primeiro; resolvidos atrás de "Ver resolvidos". Sem chamado, a lista não aparece.
- "Abrir chamado": folha com um campo só. O título é o começo do texto.
- Tocar num chamado abre a conversa dele em folha (`?chamado=1042`), no visual atual. Resolvido há até 7 dias mostra "Deu certo" e "Ainda preciso de ajuda" (este pede um texto e reabre).
- O cartão do Painel vira "Novidade no chamado #1042". O selo do menu conta chamados com novidade.
- Dúvidas comuns e outros contatos ficam como estão.
- **Quem vê:** a dona vê todos os do salão. Gerente, recepção e profissional veem só os que abriram (pelo app, ou pelo WhatsApp com o telefone do login), porque chamado pode falar de cobrança e nenhum desses papéis vê dinheiro do salão.

## No Admin (`/admin/suporte`)
- Lista em três abas: **Precisa de você** (padrão, mais antigo no topo, com tempo de espera), **Com o cliente**, **Resolvidos**.
- Folha do chamado: cliente e salão, motivo, resumo da IA, conversa, "Abrir no WhatsApp". Um campo de texto e três envios: **Responder**, **Pedir informação**, **Resolver**. Os três exigem texto.
- Cada resposta mostra se o WhatsApp entregou o envio: enviado, na fila, falhou, ou "a pessoa pediu para parar".
- O número no menu passa a contar os chamados que precisam do dono.
- "Conversas com você" e o cartão de conexão ficam.
- Resumo da manhã: ganha "N chamados esperando há mais de 24 h", se houver.

## Avisos

| Acontece | Cliente no WhatsApp | Cliente no app | Dono (push e ntfy) |
| --- | --- | --- | --- |
| Abre pelo WhatsApp | resposta da conversa | aparece na lista | "Chamado #1042: erro no app" |
| Abre pelo app | "Recebemos o chamado #1042…" | aparece na lista | idem |
| Equipe responde ou pede informação | texto da equipe com o número | push + novidade | não |
| Resolvido | texto da equipe + "Deu certo por aí?" | push + novidade | não |
| Cliente responde ou reabre | confirmação curta | conversa | "Resposta no chamado #1042" / "reaberto" |

- Push e ntfy nunca levam nome, telefone nem texto. Número e motivo podem ir.
- Push do cliente vai só para quem pode ver o chamado (a dona e quem abriu), não para a equipe toda.
- Destino no WhatsApp: o telefone que abriu. Aberto pelo app: o telefone do login. Sem ele, fica só no app; o telefone comercial não serve, porque pode ser o da recepção.
- Quem mandou PARAR não recebe no WhatsApp; no app continua.
- **Envio durável:** a action grava a mensagem com `wa_status = 'pending'` e o worker envia (a cada minuto). Com o número fora do ar, a rodada nem começa: o aviso espera, sem gastar tentativa, por até 24 h. Conectado, tenta até 5 vezes; número recusado falha na hora. O que falhou mostra "Enviar de novo" no Admin. A reserva da linha impede envio duplo entre duas rodadas; se o worker cair depois de enviar e antes de gravar, a linha fica presa em `sending` e é marcada como falha, sem reenvio: um aviso perdido e visível é melhor que um repetido.
- O envio usa `supportMessaging()` (marca invisível) e entra no histórico da conversa como `notice`, para a IA saber do que a pessoa está falando.

## Dados (migration nova, próxima livre: 0159)
- `support_tickets`: `id`, `number` (sequencial a partir de 1001), `tenant_id` (nulo sem conta; cascade), `phone` (nulo), `opened_by` (login, nulo), `source` (`whatsapp`, `app`), `reason`, `title`, `summary`, `status`, `waiting_since` (desde quando o cliente espera a equipe; vazio se a equipe falou por último), `phone_key`, `resolved_at`, `confirmed_at`, `status_changed_at`, `created_at`.
- `support_ticket_messages`: `id`, `ticket_id` (cascade), `tenant_id`, `author` (`customer`, `team`, `system`), `user_id`, `body`, `external_id` (id do WhatsApp, único: webhook repetido não duplica), `read_at`, `wa_status` (`none`, `pending`, `sending`, `sent`, `failed`, `skipped`), `wa_attempts`, `wa_claimed_at`, `created_at`.
- RLS: `app_user` lê e escreve só o próprio salão, e só como `customer`. O recorte por papel é feito na consulta, num ponto único. Linhas sem salão só o servidor vê.
- **Conversas antigas:** a migration copia cada conversa de `support_messages` para um chamado "Conversa anterior": aberto se a última mensagem é do salão, senão resolvido. Só a dona vê esse chamado, porque a conversa antiga misturava autores. Nada é enviado. `support_messages` fica intacta, sem uso, e sai em outra migration depois.
- **Retenção:** resolvido com conta, 12 meses; sem conta, 90 dias após resolver. Some com o salão.
- Limites: 10 mensagens por hora e 5 chamados novos por dia, por salão (app) ou telefone (WhatsApp). Passou do limite no WhatsApp: entra no chamado mais recente; sem nenhum, vale o aviso de hoje.

## Falhas
- Banco falha ao abrir pelo WhatsApp: a pessoa recebe o texto atual de "passei para a equipe" (sem número) e o dono o aviso atual. Nunca um número que não existe.
- Aviso ao dono falha: o chamado continua na lista.

## Entregas
1. **Base, app e Admin:** tabelas, conversas antigas, telas, push. Já útil sozinha.
2. **WhatsApp:** IA abre, acompanha e reabre; envios pelo worker; encerramento em 7 dias; resumo da manhã.

A migration roda no deploy da entrega 1, só com o OK do Fernando para juntar.

## Como conferir
- Regras de situação puras, com teste de cada transição.
- Banco: RLS entre salões, profissional não vê o da dona, cópia das conversas antigas, dois workers não enviam duas vezes, resposta durante o silêncio entra no chamado.
- Prova da IA: casos novos (abre com título, pergunta antes quando falta dado, não abre para dúvida do guia, junta ao existente, informa situação, confirma, reabre, recusa número de outra pessoa). Meta atual mantida.
- WhatsApp real: abrir, responder pelo Admin, resolver, dizer "não deu certo".

## Decisões minhas, para conferir
Numeração a partir de 1001; reabertura e encerramento em 7 dias; no máximo 3 abertos por pessoa; envio a qualquer hora, porque é resposta a um pedido dela; só a dona vê todos os chamados do salão; o resto da equipe vê os próprios e perde de vista a conversa antiga do salão, que hoje toda a equipe vê.
