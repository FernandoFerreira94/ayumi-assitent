# Base de fatos para 3 vídeos explicativos da Bubbly

**Atualizado em 07/12/2026 (main em #384).** Este arquivo é a **base de fatos para o brainstorming do roteiro**. O roteiro final (falas, ritmo, cenas) passa pelo brainstorming antes de ser escrito; aqui só há fatos conferidos nas fichas de `docs/modulos/` e no código, mais sugestões marcadas como tal. **Nada aqui gasta crédito** (sem voz, imagem ou vídeo gerados).

## Pegada comum (referência: reel "Entrevista dos mascotes")

Fonte do formato: `Projetos\bubbly\reels\projetos-hyperframes\bubbly-entrevista\roteiro-vozes.md` e `docs\2026-12-04-entrevista-mascotes-design.md`. Não copiar o roteiro; aproveitar o jeito de fazer.

- **Formato:** reel vertical 1080x1920, cerca de 55 a 60 s, falas emendadas como conversa (pausa de cerca de 0,15 s entre vozes). Primeiro sai versão muda com legenda em balão; as vozes entram depois.
- **Quem governa:** a **Bolha** conduz (no reel, entrevista candidatos; aqui, é a central que governa os módulos). Cada candidato/módulo aparece com a cara de um mascote existente e "explica" o que faz, em fala curta, com chips/cards na tela e carimbo verde ("CONTRATADO") ao fechar cada ponto.
- **Tom:** leve, brincalhão, nunca grosso. Bolha é segura e divertida; candidatos têm personalidade própria. Frases curtas, palavra-chave em destaque.
- **Vozes de referência já aprovadas (ElevenLabs):** Bolha = Marianne (`PZMcMFpToj1IIYF0QDwX`), Topete = Liam (`TX3LPaxmHKxFdv7VOQHJ`), mascote do WhatsApp = Larissa (`xcNJswC7UcxsIiCuih19`). Demais mascotes sem voz definida (decidir no brainstorming).
- **Visual:** só a cara do mascote, igual ao app (SVG, 10 humores no app); tema claro lavanda `#f6f5fb`, roxo `#6D4AFF`, fonte Quicksand; sem corpo novo de mascote.
- **Regras de marca do reel anterior que valem aqui:** sem robô; sem marca real em IA genérica; **sem preço**; não dizer "IA treinada"; não citar o Fernando; não chamar o mascote do WhatsApp de "Rabo" (nome não aparece nem é dito); Bubbly pronuncia-se "Bâbli"; fechamento com marca Bubbly e botão "Teste grátis".
- **Produto:** sempre "Bubbly" (nunca "Ayumi").

## Mascotes existentes (fonte: [marca-ui.md](../modulos/marca-ui.md), 24, sem robô)

- Padrão: **Bolha** (lavanda).
- Masculino: Topete (barbearia, azul-marinho), Barba, Boné, Coque, Fone, Óculos.
- Feminino: Cachos, Franja, Rabo (turquesa), Tranças, Gatinho, Lenço.
- Animais: Mia, Caramelo, Lulu, Pingo, Mel, Bambu, Dino, Tubarão, Polvo, Gorila, Abóbora.
- No reel anterior: Clone = Bolha cinza genérica (IA genérica que "não conhece seu salão"); Dino com gorro de Natal.

---

## Vídeo 1: plano Individual (quem trabalha sozinha)

- **Objetivo:** mostrar que uma profissional sozinha tem o dia inteiro organizado em um só app e que os módulos conversam entre si.
- **Público:** profissional autônoma de beleza/barbearia, sem equipe.
- **Estado:** tudo abaixo está **na main** (conferido nas fichas citadas).

### Pontos por módulo (mascote = sugestão, a decidir no brainstorming)

| # | Módulo | Mascote (sugestão) | Fato para a cena | Ficha |
|---|---|---|---|---|
| 1 | Agenda | Polvo (multitarefa) | Agendar, editar, remarcar, mudar status, bloqueios e pausas, visões dia, mês e ano | [agenda.md](../modulos/agenda.md) |
| 2 | Clientes | Mel | Cadastro, busca, cartão da cliente, importar contatos | [clientes.md](../modulos/clientes.md) |
| 3 | Serviços | Tranças | Catálogo com valor, duração, cor, ordem; dá para pausar um serviço | [servicos.md](../modulos/servicos.md) |
| 4 | Vagas e expediente | Pingo | Expediente e pausa por dia, horários livres, texto pronto para divulgar | [vagas.md](../modulos/vagas.md) |
| 5 | Retorno da cliente | Caramelo | Retorno aproximado por serviço; ao concluir, pergunta "Marcar o retorno?" com vagas | [agenda.md](../modulos/agenda.md), [servicos.md](../modulos/servicos.md) |
| 6 | Financeiro | Óculos | Previsto e recebido por período, despesas avulsas e fixas, pizza por serviço | [financeiro.md](../modulos/financeiro.md) |
| 7 | Produtos | Boné | Catálogo de revenda e uso, estoque por extrato; compra vira despesa "Produtos" | [produtos.md](../modulos/produtos.md) |
| 8 | Carteira da cliente | Gatinho | Extrato do dinheiro da cliente (sinal, crédito, devolução, pacotes), política de cancelamento/falta, Pix | [carteira.md](../modulos/carteira.md) |
| 9 | WhatsApp | Rabo (voz da "gerente do WhatsApp"; sem dizer o nome) | Conectar o número, receber e enviar, a IA lê as respostas das clientes | [whatsapp.md](../modulos/whatsapp.md) |
| 10 | Lembretes | Mia | 1º e 2º aviso, "não respondeu", textos editáveis | [lembretes.md](../modulos/lembretes.md) |
| 11 | Avisos do dia e push | Fone | Push para a profissional: bom dia, folga, fim do expediente, semana, feriados | [avisos-push.md](../modulos/avisos-push.md) |
| 12 | Google e calendário do iPhone | Cachos / Lenço | Espelhar agendamentos no Google Agenda e importar eventos como ocupado; link assinado para o iPhone | [google.md](../modulos/google.md), [calendario-iphone.md](../modulos/calendario-iphone.md) |
| 13 | Perfil, Ajustes e marca | Gorila / o próprio mascote escolhido | Cada pessoa escolhe seu mascote (24 opções); instalar o app; Siri e Atalhos só no app nativo | [perfil-ajustes.md](../modulos/perfil-ajustes.md), [marca-ui.md](../modulos/marca-ui.md), [atalhos.md](../modulos/atalhos.md) |
| 14 | Suporte | Bambu | Conversa da profissional com a equipe em Ajustes > Ajuda | [suporte.md](../modulos/suporte.md) |

### Dinâmica entre os módulos (o fio da história; a Bolha governa)

Fluxos conferidos em [README.md](../modulos/README.md) (seção "Fluxos que cruzam módulos"):

1. **Agendar:** a agenda grava, espelha no Google e manda a mensagem de agendamento pelo WhatsApp.
2. **Lembrete:** o sistema manda o 1º e o 2º aviso; se a cliente não responde, a profissional recebe o aviso "não respondeu".
3. **Resposta da cliente:** a IA lê a resposta; confirmar muda o status do agendamento e vira push e sino para a profissional (detalhes e limites no vídeo 3).
4. **Dinheiro:** sinal e restante entram na carteira e aparecem no Financeiro; compra de produto vira despesa.
5. **Vagas:** expediente menos agendamentos e bloqueios (inclui eventos do Google) vira horários livres para divulgar; o retorno da cliente sugere esses horários.

### Não prometer (Vídeo 1)

- Agenda automática (IA que marca, remarca e cancela sozinha): **planejada**, não existe.
- Link público de agendamento, sinal online, lista de espera, avaliação, anamnese: aparecem como "em breve" no Empresa; não são do Individual na main.
- Push nativo no app da loja (iPhone sem notificação), venda dentro do app da loja ("app não vende nada").
- Preços e cobrança: não citar; hoje os dois planos são grátis e sem trava, e a cobrança ainda não começou.
- Painel de assinantes e pagamentos (é interno, do dono do produto).
- A Bolha da Bubbly (bot de vendas) ainda **não atende ninguém**: falta ligar o número. Não mostrar como se já respondesse no WhatsApp real.

---

## Vídeo 2: plano Empresa (equipe)

> **AVISO FORTE:** na main **quase nada** do plano Empresa existe. Quase tudo está **só na branch `claude/empresa`**, ainda não na main (conferido em 07/12/2026 contra `origin/main` e `origin/claude/empresa`). Na main não há `professionals`, papéis (`role`), convites, comissão, Gestão nem fechamento. Todo o conteúdo abaixo é "só em claude/empresa" salvo quando dito. No reel anterior, o Dino fala "próxima atualização": manter essa linha de **novidade que ainda vai chegar**, nunca "já está disponível".

- **Objetivo:** mostrar a dona de estabelecimento com equipe no comando: cada pessoa vê só o que deve, o sistema calcula o que pagar a cada profissional e a dona fecha o período.
- **Público:** dona ou dono de salão/barbearia com mais de uma pessoa atendendo.
- **Fonte única:** [plano-empresa.md](../modulos/plano-empresa.md).

### Pontos (mascote = sugestão)

| # | Ponto | Mascote (sugestão) | Fato para a cena | Status |
|---|---|---|---|---|
| 1 | Montar a equipe | Dino (já anuncia "a equipe inteira no Bubbly" no reel) | Tela Equipe: adicionar, renomear, cor própria, desativar e reativar; profissional pode existir sem login | só em claude/empresa |
| 2 | Convites | Lenço | A dona convida profissional ou gerente, a gerente só profissional; link que vale 7 dias, uso único; quem recebe escolhe "Entrar na equipe" ou "Agora não" | só em claude/empresa |
| 3 | Papéis | Franja (gerente), Coque (profissional) | Dona vê tudo; gerente vê agenda, clientes e serviços sem nenhum R$; profissional vê só a própria agenda e os próprios números; permissões checadas no servidor | só em claude/empresa |
| 4 | Agenda por profissional | Polvo | Cada uma com agenda, expediente e bloqueios próprios; a dona filtra "Todas" ou uma pessoa; gaveta dos Próximos separa por profissional | só em claude/empresa |
| 5 | Vínculo CLT | Óculos | Salário (informativo) e comissão em % sobre o recebido | só em claude/empresa |
| 6 | Vínculo Parceria | Gatinho | Salão-Parceiro (Lei 13.352): % que fica com o estabelecimento; a profissional fica com o resto | só em claude/empresa |
| 7 | Vínculo Aluguel de espaço | Boné | Valor por dia, semana ou mês; os serviços são dela e ela paga o aluguel ao estabelecimento | só em claude/empresa |
| 8 | Recursos | Pingo | Interruptores da dona: Comissão automática, "Profissional vê todos os clientes", Calendário do estabelecimento, Fechamento da equipe. **Não são cadeiras nem salas** | só em claude/empresa |
| 9 | Gestão e Meus números | Tubarão / Mel | Dona vê quanto a equipe vai receber, ocupação, faltas, onde sobra horário; a profissional vê só os números dela | só em claude/empresa |
| 10 | Fechamento do período | Bolha (carimbo) | Semanal, 2 semanas, quinzenal ou mensal; a dona confere, lança ajuste avulso e fecha; o fechamento não muda depois | só em claude/empresa |
| 11 | Pagamento da equipe | Caramelo | Marcar "pago" (ou "recebido", no aluguel) com forma, data e comprovante opcional; a profissional recebe aviso e abre o recibo para imprimir | só em claude/empresa |
| 12 | Exportar | Barba | Só a dona: PDF e planilha CSV | só em claude/empresa |
| 13 | Passo a passo "Monte sua equipe" | Bolha | 7 passos que se marcam sozinhos (profissionais, convites, horários, papel e vínculo, Recursos, calendário, WhatsApp) | só em claude/empresa |

Dinâmica do mês (resumo da seção 10 de plano-empresa): monta a equipe, dia a dia cada uma na sua agenda, atendimento concluído calcula a parte de cada uma, a dona acompanha na Gestão, fecha, paga por fora (Pix, dinheiro ou transferência) e exporta.

### Não prometer (Vídeo 2)

- **Nada disso está na main.** Usar sempre o enquadramento "próxima atualização", como o Dino do reel.
- Dinheiro na conta de cada profissional: hoje só "no estabelecimento"; a opção "na conta da profissional" está desabilitada e o servidor recusa.
- Comissão de produto, repasse da taxa da maquininha, maquininha padrão por profissional: só proposta, sem código.
- Recursos "em breve" (sem interruptor): Link de agendamento, Sinal online, Lista de espera, Avaliação, Aniversário, Anamnese, Agenda automática.
- Divulgação (promoção em lote): só a base, **sem telas**; ainda não dá para a dona usar.
- WhatsApp oficial do estabelecimento: planejado, não existe; o Empresa usa o mesmo caminho de mensagens da main.
- Recibo sem CPF/CNPJ e sem percentual; Exportar ainda usa o mês, não o período de fechamento (lacunas conhecidas).
- Preços do Empresa: não citar.
- Agenda automática: adicional pago, planejado, não está no código.

---

## Vídeo 3: a IA do WhatsApp, com a dona no controle

> **DIVERGÊNCIA registrada:** a visão pedida (um agente que opera com configuração de aprovação e liberação, em que a dona define o que ele pode fazer sozinho) **não existe no código**. Não há tela nem regra de "aprovar antes de agir" nem "liberar remarcar/cancelar sozinha" (conferido em `src/` na main e documentado em [bolha.md](../modulos/bolha.md)). O que existe é a IA que lê as respostas da cliente ao lembrete, descrito abaixo. O roteiro deve usar só isso, ou apresentar o resto claramente como visão futura.

- **Objetivo:** mostrar que a IA do WhatsApp trabalha para a dona, não no lugar dela: faz pouco, com certeza, e chama a dona para o resto.
- **Público:** profissional ou dona que tem receio de "robô falando com minhas clientes".
- **Fonte:** [bolha.md](../modulos/bolha.md) (Parte A), [whatsapp.md](../modulos/whatsapp.md), [lembretes.md](../modulos/lembretes.md).
- **Estado:** o que vem abaixo em "o que existe" está **na main**.

### O que existe (na main), por ponto de cena

| # | Ponto | Mascote (sugestão) | Fato |
|---|---|---|---|
| 1 | Lembrete com opções | Mia + Rabo (gerente do WhatsApp) | O lembrete termina com "Pode me confirmar?" e as opções 1 Confirmado, 2 Reagendar, 3 Cancelar; número sozinho vale sem IA |
| 2 | Confirma só com certeza alta | Bolha | A IA lê a resposta em texto livre e só aplica com confiança de pelo menos 0,9; abaixo disso, nada vai para a cliente e a dona recebe "precisa de você" |
| 3 | Nunca cancela nem remarca sozinha | Bolha (carimbo "decisão da dona") | Pedido de remarcar ou cancelar vira **pedido**: o horário continua reservado até a dona decidir |
| 4 | Sugere horários para a dona decidir | Polvo | No card "Quer remarcar" em Pendências aparecem até 4 horários livres; a dona escolhe e decide "Remarcar e avisar" ou "sem avisar". A cliente só recebe "Anotado… confirmo o novo horário por aqui" |
| 5 | Cala quando a dona escreve | Fone | Se a dona escreveu nas últimas 12 h, a IA nem é chamada |
| 6 | Sino e push | Fone | A dona recebe aviso quando a cliente confirma, quer cancelar, quer remarcar ou não respondeu (60 min depois do 2º aviso) |
| 7 | Mensagens editáveis e liga/desliga | Lenço | Em Ajustes > Mensagens: Agendamento, 1º aviso, 2º aviso, Sinal pendente, Remarcação, Cancelamento e respostas ("Confirmado", "Reagendar", "Cancelar") podem ser editadas, restauradas ao padrão e ligadas ou desligadas; partes críticas (link de pagamento, opções 1/2/3) ficam travadas |
| 8 | Revisar antes de conectar | Rabo | Antes de conectar o WhatsApp a dona vê o aviso "Revisar mensagens" / "Já revisei, conectar" |
| 9 | Limites | Bolha | Máximo de 3 leituras da IA por pergunta; 3 respostas automáticas por cliente em 24 h; silêncio de 21 h às 6 h; cliente que manda SAIR deixa de receber, VOLTAR desfaz |
| 10 | Comprovante do sinal | Gatinho | A IA lê a foto ou PDF e só confirma sozinha se tudo bater; senão a dona decide |
| 11 | Conversa na mão | Mel | A dona abre o histórico completo e responde ela mesma, com tiques de enviada, entregue e lida |

Detalhe de voz: o texto automático do salão **sai com a voz da dona**, pelo número dela; não se apresenta como Bolha.

### Não prometer (Vídeo 3)

- **Agente que opera com configuração de aprovação ou liberação:** não existe. Não mostrar tela de permissões.
- **Agenda automática** (IA que marca, remarca e cancela sozinha, oferece horários à cliente): só plano, adicional pago. Na main a IA não marca horário novo, não oferece horários à cliente e não cancela.
- **Tela de permissões / escolher o que a IA pode fazer sozinha:** só plano.
- **Regras próprias da dona para a IA** (`ai_rules`, até 1.000 caracteres): a coluna e a action existem, mas **não há campo na tela**; em Ajustes > Mensagens o cartão "Leitura das respostas" é só informativo. Também não há liga/desliga da IA na tela (ela fica sempre ligada). Atenção: a ficha antiga do bot afirmava o contrário; está corrigida em [bolha.md](../modulos/bolha.md).
- Cuidado com a fala "Tudo sozinha" do reel anterior: não vale aqui. A IA confirma e registra pedidos; cobrar o restante, remarcar e cancelar não são ações dela.
- **Bolha da Bubbly (bot de vendas/suporte):** é outra coisa, do número da Bubbly, e ainda não atende (falta o número e os valores finais). Não confundir com a IA do salão.
- Preços e franquia de mensagens; aviso aos 80%: planejados.
- "IA treinada" e treinar modelo com mensagens: não dizer (as mensagens não entendidas ficam 90 dias só para a equipe melhorar as regras; nada treina modelo).

---

## Perguntas em aberto para o brainstorming

- Os três vídeos usam o mesmo elenco de mascotes ou cada um tem o seu? (Sugestões acima podem se repetir entre vídeos.)
- Vozes dos mascotes novos (só Bolha, Topete e a gerente do WhatsApp têm voz de referência).
- Vídeo 2: há risco de o cliente achar que Empresa já está disponível; definir como a legenda "próxima atualização" aparece.
- Vídeo 3: aceitar apresentar a visão de aprovação/liberação como "futuro" ou cortar.
