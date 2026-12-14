# Plano Empresa (estabelecimento com equipe)

**Atualizado em 07/12/2026.** Mapa de tudo o que o plano Empresa do Bubbly faz, com o estado real de cada item. Serve de base para vídeos e textos para clientes. Preços não entram aqui: ficam em [../decisoes/proposta-planos-precos.md](../decisoes/proposta-planos-precos.md). Comparação com o Individual: [../decisoes/individual-x-empresa.md](../decisoes/individual-x-empresa.md).

## Estado do código (leia primeiro)

Conferido em 07/12/2026 contra `origin/main` e `origin/claude/empresa`.

- **Na main: quase nada do Empresa.** Não existem `professionals`, `role` em `memberships`, `team_invites`, plano, comissão, Gestão nem fechamento. O que existe na main são peças que o Empresa vai reaproveitar (Mercado Pago do estabelecimento, `payment_accounts` com `professional_id` reservado, sinal, mensagens, agenda, clientes).
- **Quase tudo está só na branch `claude/empresa`** (ainda não na main). Ela recebeu a main por etapas (schema, pagamentos e mensagens, agenda e menu, docs e marca) e inclui equipe, convites, papéis, comissão, Recursos, passo a passo, Gestão, Meus números, Exportar, gaveta por profissional e fechamento do período.
- **A divulgação (#380) também está só na `claude/empresa`**, não na main: o commit `9fad072f` está em `origin/claude/empresa` e não é ancestral de `origin/main`. É só a base (regras, banco e envio em lote), sem telas.
- Hoje os dois planos são grátis e sem trava de recurso. Existem dois planos: Individual e Empresa. A cobrança ainda não começou.
- Legenda usada abaixo: **(na main)**, **(só em claude/empresa, ainda não na main)**, **(planejado, não está no código)**.

## O que o plano Empresa é

Um estabelecimento com mais de uma pessoa atendendo. A dona (ou o dono) continua no comando e ganha:

1. Equipe com acesso por papel (gerente e profissional).
2. Uma agenda para cada profissional, com a dona vendo todas.
3. Cálculo do que pagar ou receber de cada pessoa (comissão, parceria ou aluguel).
4. Gestão para acompanhar a equipe e fechar o período.
5. Calendário do estabelecimento (Google e iPhone da dona recebem tudo).
6. WhatsApp oficial do estabelecimento (planejado, ver abaixo).

O salão vira Empresa sozinho quando passa a ter 2 ou mais profissionais ativas; só sobe, desativar depois não volta ao Individual. Há também a pergunta no primeiro acesso, "Você trabalha só ou com equipe?" (só do código, nada obriga a responder). (só em claude/empresa, ainda não na main)

## 1. Gestão de funcionários

### Equipe e profissionais (só em claude/empresa, ainda não na main)
- Tela **Equipe** (dona e gerente): lista, adiciona, renomeia, escolhe a cor, desativa e reativa profissionais. Uma profissional pode existir sem ter login (só como agenda).
- Desativar quem tem atendimentos futuros exige escolher: passar os atendimentos para outra pessoa ou cancelar. O histórico fica. Nunca se desativa a última profissional ativa.
- Cada profissional tem cor própria (bolinha com as iniciais) para se reconhecer na agenda.

### Convites (só em claude/empresa, ainda não na main)
- A dona convida **profissional ou gerente**; a gerente só convida profissional.
- O convite é um link (`/convite/...`), vale 7 dias, uso único. Pode ser preso a um e-mail: aí só a conta daquele e-mail aceita.
- A entrada é sempre explícita: quem recebe vê o nome do estabelecimento e o papel, e escolhe **Entrar na equipe** ou **Agora não**. Cadastrar-se nunca coloca a pessoa num estabelecimento sozinho.
- Uma pessoa, um estabelecimento: quem já tem estabelecimento próprio vê um aviso e não entra por convite.
- Quem entra por convite vai direto para a agenda (não refaz o primeiro acesso).

### Papéis e o que cada um vê (só em claude/empresa, ainda não na main)

| | Dona | Gerente | Profissional |
|---|---|---|---|
| Agenda | todas | todas | só a dela |
| Clientes | todos | todos | os que atendeu ou cadastrou; todos se a dona ligar "Profissional vê todos os clientes" |
| Serviços | edita, vê receita | edita, sem receita | "Meus serviços" (Aluguel edita os próprios) |
| Equipe | tudo | nome, cor, horários e convite de profissional | não abre |
| Dinheiro do estabelecimento (Financeiro, Planos, Pagamentos, WhatsApp, Mensagens, Recursos) | sim | não | não |
| Vínculo, comissão, "como recebe" | sim | não | só a própria parte |
| Gestão | sim, com R$ | sim, sem nenhum R$ | vai para Meus números |
| Exportar | sim | não | não |

Detalhes úteis:
- A gerente nunca recebe valores em reais do servidor, nem com a comissão ligada. No Painel não vê ganhos do dia, "recebido no mês" nem receita de serviços; nas clientes vê pacotes (nome, sessões, validade) mas nunca preço.
- A profissional vê só os números dela; não abre Financeiro, Planos, Agendamentos, Serviços (só consulta), Vagas, Equipe, Recursos nem Gestão.
- A dona pode trocar o papel de quem já entrou (gerente para profissional e o contrário). O papel da dona nunca muda.
- Gerente "recepção" (sem agenda própria) aparece como "Recepção · não atende".
- As permissões são checadas no servidor, não só escondidas na tela.

### Avisos por pessoa (só em claude/empresa, ainda não na main)
- Notificações de resposta da cliente e de "não respondeu" vão para a profissional do atendimento e para a dona e a gerente.
- O resumo do dia: dona e gerente recebem o do estabelecimento; a profissional, o da própria agenda.
- Nos textos de WhatsApp existe a chave `{profissional}` (some se há só uma ativa).

## 2. Como a dona gerencia o que paga a cada profissional

### Vínculos aceitos (só em claude/empresa, ainda não na main)
Exatamente **três** vínculos no código (`employee`, `partner`, `rent`). Cada um abre só os próprios campos:

| Vínculo (nome na tela) | Campos | Como a parte da profissional é calculada |
|---|---|---|
| **Vínculo CLT** (funcionária) | salário (só informativo, não entra na conta) e comissão em % (opcional, 0 a 100) | % de comissão sobre o recebido |
| **Parceria** (Salão-Parceiro, Lei 13.352) | % que fica com o estabelecimento (obrigatório, 0 a 100) | 100% menos a % do estabelecimento |
| **Aluguel de espaço** | valor (maior que zero) e período: **dia, semana ou mês** | os serviços são dela (cria e precifica em "Meus serviços"; a dona só vê); ela paga o aluguel ao estabelecimento |

Regras que valem para os três:
- Base de cálculo: o que foi recebido nos atendimentos concluídos, mais o sinal retido de faltas. Cancelado não entra.
- Aluguel por dia conta dias com atendimento concluído; por semana, cada semana uma vez só; por mês, cada mês uma vez só (semana que cruza dois meses é cobrada uma vez, no mês da quinta-feira).
- Quem já existia fica como "funcionária, sem comissão, dinheiro no estabelecimento".
- Trocar o vínculo recalcula o mês inteiro (não guarda histórico de vínculo) e a tela avisa.
- O resultado vira "a pagar" ou "a receber" por profissional: no CLT e na parceria o estabelecimento paga a parte dela; no aluguel ela é quem paga.
- O cálculo só roda com **Comissão automática** ligada em Recursos.

Fora do que existe (não inventar em vídeo): comissão de produto, repasse da taxa da maquininha na comissão e maquininha padrão por profissional estão como proposta ou decisão, sem código. (planejado, não está no código)

### Onde cai o dinheiro (parcial)
- Hoje só vale "no estabelecimento": todo recebimento cai na conta Mercado Pago do estabelecimento. (só em claude/empresa, ainda não na main)
- "Na conta da profissional" aparece desabilitado e o servidor recusa (`NEEDS_MERCADO_PAGO`): depende de cada profissional ter a própria conta Mercado Pago. (planejado, não está no código; a tabela `payment_accounts` da main já reserva o `professional_id` para isso)

### Como recebe (só em claude/empresa, ainda não na main)
- Cada profissional tem "Como recebe": **Pix, dinheiro, transferência ou outro**, com os dados quando precisa. Só a dona vê. Entra em "Baixar meus dados" (LGPD).

## 3. Recursos

Atenção: **Recursos não são cadeiras ou salas.** Não existe cadastro de cadeira, sala ou espaço físico. "Recursos" é a tela de interruptores do estabelecimento (só da dona), no menu, grupo Gestão. (só em claude/empresa, ainda não na main)

Interruptores que funcionam:
- **Comissão automática**: liga o cálculo de quanto pagar ou receber de cada profissional (e com ele a Gestão com valores e o fechamento).
- **Profissional vê todos os clientes**: desligado, cada uma vê só os que atendeu ou cadastrou.
- **Calendário do estabelecimento**: o Google e o iPhone da dona recebem os atendimentos de todas (ou só os dela). Vale para os próximos atendimentos, não refaz o que já está no Google.
- **Fechamento da equipe**: escolher o período (ver seção 5), só com a comissão ligada.
- **IA no WhatsApp**: atalho para Ajustes > Mensagens.

Aparecem apagados como "em breve" (sem interruptor): Link de agendamento, Sinal online, Lista de espera, Avaliação, Aniversário, Anamnese e Agenda automática. (planejado, não está no código nesta tela)

## 4. Agenda por profissional

(só em claude/empresa, ainda não na main)
- Cada profissional tem agenda, expediente e bloqueios próprios; duas profissionais atendem no mesmo horário, a mesma não. Bloqueio do estabelecimento todo (feriado, evento) vale para todas.
- Dona e gerente escolhem **Todas** ou uma profissional (filtro "Todos / por profissional"); a escolha fica salva ao trocar de dia. Ao agendar, escolhem com quem. A profissional só vê e agenda a própria agenda.
- Vagas e horários livres respeitam a profissional escolhida.
- **Gaveta dos Próximos (celular):** com 2 ou mais ativas, separa por profissional (chips e blocos). A profissional vê só a dela; a gerente vê todas sem "Já gastou"; a dona vê tudo. (só em claude/empresa, ainda não na main; #337)
- **Calendário por profissional:** Google e link do iPhone são de cada uma; a dona pode receber todos no dela (Recursos). iCloud continua do estabelecimento.
- Na main a agenda segue de uma pessoa só. (na main)

## 5. Fechamento de período

(só em claude/empresa, ainda não na main; #359) Só existe com a comissão ligada.

- A dona escolhe o ritmo em Recursos > Fechamento da equipe: **semanal, a cada 2 semanas, quinzenal (1 a 15 e 16 ao fim) ou mensal**.
- Terminado o período, a Gestão mostra a barra "Fechar 1 a 15 dez". Antes de fechar a dona confere linha por linha, pode lançar **ajuste avulso** (soma ou desconto) e fecha. O fechamento é um retrato que não muda depois (um período fecha uma vez só; períodos seguem sem buraco nem sobreposição).
- **Marcar pago** (profissional) ou **recebido** (aluguel): forma, data, observação e **comprovante** opcional (foto jpeg/png/webp até 2 MB). Desfazer só no mesmo dia e com motivo.
- A profissional recebe aviso, vê o relatório do período, e abre o **recibo** (página para imprimir). A gerente não vê nada disso.
- Se um atendimento for editado depois do fechamento, a diferença cai como correção no período seguinte (uma vez só).
- Comprovantes são apagados após 5 anos; os dados de pagamento saem no "Baixar meus dados".
- Lacunas conhecidas: recibo sem CPF/CNPJ e sem percentual; Exportar da Gestão ainda usa o mês, não o período de fechamento.

## 6. Gestão, Meus números e Exportar

(só em claude/empresa, ainda não na main; #336)

- **Gestão** (dona e gerente; aparece com 2 ou mais ativas): período por chips; "A pagar à equipe" como número grande (com comissão ligada e só para a dona; senão "Ocupação do estabelecimento"); lista por profissional com atendimentos, ocupação, faltas, serviços mais feitos, clientes novas e, para a dona, recebido, parte e acerto; mapa dia x turno (manhã, tarde, noite) mostrando onde sobra horário, com dica e link para Vagas; folha de cada profissional com "Ver atendimentos" e "Vínculo e comissão".
- **Ocupação** = minutos agendados sobre minutos de expediente aberto. **Faltas** = faltas sobre concluídos mais faltas.
- **Meus números** (profissional): só os dela, parte dela ou aluguel, variação para cima ou para baixo contra o período anterior, retornos para chamar e atalho para horários. Com comissão ligada segue os períodos de fechamento e mostra a lista de fechamentos.
- **Exportar** (só a dona): **PDF** (página de impressão) e **planilha CSV** (separador ";" e acentos corretos). Com a comissão desligada sai sem nenhum valor em reais. Gerente e profissional não têm o botão e o endereço responde "sem permissão".
- Menu por intenção: grupos Início, Agenda, Gestão (Gestão, Equipe, Recursos, Clientes, Serviços, Financeiro), Conta. A dona com equipe vê o selo **Admin** em Recursos, Financeiro e Planos. A profissional vê "Meu trabalho" com Meus números e Meus serviços.

## 7. Divulgação

(só em claude/empresa, ainda não na main; #380) **Só a base, sem telas**: ainda não dá para a dona usar.
- Só recebe quem autorizou. A autorização nasce desmarcada e guarda data e origem (dona marcou ou, no futuro, a própria cliente pelo link público).
- Toda promoção termina com "Para não receber mais novidades, responda SAIR." (o sistema acrescenta). SAIR apaga a autorização; VOLTAR religa só os avisos da agenda.
- A dona vê quanto da franquia do mês vai usar antes de enviar, nunca o custo por mensagem. A franquia proposta é por profissional ativa por mês e ainda é proposta, não está decidida.
- Envio aos poucos, 20 por rodada, de segunda a sábado, das 9h às 18h; dá para cancelar o que não saiu.
- Falta: telas, link público com a caixa "quero novidades", compra de pacote de mensagens e cobrança do excedente. (planejado, não está no código)

## 8. Passo a passo de configuração

(só em claude/empresa, ainda não na main) Cartão "Monte sua equipe" no Painel e no topo da Equipe, só para a dona, quando o estabelecimento é Empresa ou ela respondeu "com equipe". Some ao terminar ou em "Fazer depois". Cada passo marca sozinho:

1. Adicionar profissionais (2 ou mais).
2. Enviar convites (cada uma com login ou convite).
3. Definir horários (todas as ativas).
4. Papel e vínculo de cada pessoa.
5. Recursos (abrir ou salvar a tela).
6. Calendário do estabelecimento (Google ou link do iPhone).
7. WhatsApp conectado.

## 9. O que muda em relação ao Individual

| | Individual | Empresa |
|---|---|---|
| Pessoas na conta | 1 | dona, gerente e profissionais (só em claude/empresa, ainda não na main) |
| Agenda | uma | uma por profissional (só em claude/empresa, ainda não na main) |
| Acesso | tudo é da própria pessoa | por papel, com o que cada um vê (só em claude/empresa, ainda não na main) |
| Comissão, parceria, aluguel | não tem | tem (só em claude/empresa, ainda não na main) |
| Gestão, Meus números, Exportar, fechamento | não tem | tem (só em claude/empresa, ainda não na main) |
| Calendário do estabelecimento | só o da própria pessoa | dona recebe todos (só em claude/empresa, ainda não na main) |
| WhatsApp | Evolution, número da própria pessoa | WhatsApp oficial do estabelecimento (planejado, não está no código); hoje o Empresa usa o mesmo caminho de mensagens da main |
| Divulgação | não tem | base pronta, sem telas (só em claude/empresa, ainda não na main) |
| Agenda automática (IA que agenda sozinha) | adicional pago | adicional pago (planejado, não está no código) |

O que continua igual nos dois: agenda, clientes, serviços, Financeiro, lembretes e avisos no WhatsApp, sinal e restante pelo Mercado Pago do estabelecimento, pacotes e créditos, Google Agenda e iPhone. (na main)

## 10. Dinâmica geral: um mês no estabelecimento

1. **Montar a equipe (uma vez).** A dona abre o passo a passo: adiciona as profissionais, manda os convites, define horários, escolhe o vínculo de cada uma (CLT, parceria ou aluguel) e liga a Comissão automática em Recursos. Escolhe o ritmo do fechamento (por exemplo, quinzenal) e como cada pessoa quer receber (Pix, dinheiro...).
2. **Dia a dia.** As clientes agendam. Cada profissional vê só a própria agenda; a dona e a gerente veem todas e podem filtrar por profissional. A gaveta dos Próximos mostra quem atende quem agora. A gerente cuida de agenda, clientes e serviços sem ver dinheiro.
3. **Atendimento e pagamento.** O sinal e o restante entram pelo Mercado Pago do estabelecimento. Ao concluir o atendimento, a parte de cada profissional é calculada sozinha (comissão, parceria ou aluguel). Faltas com sinal retido entram na conta.
4. **Acompanhar.** Na Gestão a dona vê, no meio do período, quanto a equipe vai receber, quem está ocupada, quem falta mais e onde sobra horário (e chama clientes para esses horários pelas Vagas). A profissional vê o próprio resultado em Meus números.
5. **Fechar.** Terminado o período, a dona confere, lança ajustes avulsos se precisar e fecha. Cada profissional recebe o aviso e o relatório.
6. **Pagar.** A dona paga por fora (Pix, dinheiro ou transferência), marca "pago" com comprovante. No aluguel, marca "recebido". A profissional abre o recibo.
7. **Exportar e repetir.** A dona exporta PDF ou planilha para a contabilidade e começa o próximo período. Edições feitas depois do fechamento viram correção no período seguinte.

## 11. Ligações com outros módulos

- [agenda.md](agenda.md): agenda por profissional, filtro, gaveta dos Próximos, expediente. Ver também [vagas.md](vagas.md) (dica de horário livre da Gestão).
- [financeiro.md](financeiro.md): hoje só da dona; a Gestão e o fechamento ficam ao lado e não substituem o Financeiro.
- [carteira.md](carteira.md): sinal, restante e conta Mercado Pago do estabelecimento; a conta por profissional é a peça reservada que o "Onde cai o dinheiro" ainda espera. Pacotes e créditos: só a dona vende e ajusta.
- [clientes.md](clientes.md): visão de clientes por profissional, retornos para chamar, autorização de promoção (divulgação).
- [servicos.md](servicos.md): gerente edita sem ver receita; profissional só consulta.
- [whatsapp.md](whatsapp.md) e [lembretes.md](lembretes.md): chave `{profissional}`, franquia e divulgação; WhatsApp oficial é o planejado do Empresa.
- [google.md](google.md) e [calendario-iphone.md](calendario-iphone.md): calendário por profissional e calendário do estabelecimento.
- [avisos-push.md](avisos-push.md): avisos por pessoa, de fechamento e de pagamento.
- [admin.md](admin.md): painel interno com a coluna de plano (só leitura).
- [perfil-ajustes.md](perfil-ajustes.md): Ajustes ficou só para configurar; Equipe e Recursos saíram para o menu. "Baixar meus dados" inclui a planilha da equipe.
- Documentos que só existem na `claude/empresa`: `equipe.md`, `gestao.md` e `fechamento.md` (fichas técnicas deste plano).

## Pontos fortes para vídeo e texto

Cada um com o estado, para não prometer o que não existe:
1. A dona convida a equipe por link e cada pessoa entra só no que precisa. (só em claude/empresa, ainda não na main)
2. A gerente toca a agenda sem ver dinheiro; a profissional vê só a própria agenda e os próprios números. (só em claude/empresa, ainda não na main)
3. Três jeitos de pagar a equipe, CLT com comissão, parceria e aluguel de espaço, com o cálculo feito sozinho. (só em claude/empresa, ainda não na main)
4. A Gestão mostra quanto a equipe vai receber, quem está ocupada e onde sobra horário. (só em claude/empresa, ainda não na main)
5. Fechamento do período (semana, quinzena ou mês) com ajuste, "pago" com comprovante e recibo. (só em claude/empresa, ainda não na main)
6. Exportar PDF e planilha para a contabilidade. (só em claude/empresa, ainda não na main)
7. Passo a passo "Monte sua equipe" guia a configuração. (só em claude/empresa, ainda não na main)
8. Divulgação só para quem autorizou, com SAIR. (só em claude/empresa, ainda não na main; sem telas ainda)
