# Horário fixo nos planos (design)

Aprovado pelo usuário em 13/12/2026 (prancha `prancha-horario-fixo.html`, cópia em `/mnt/project-files/horario-fixo/`).

## Intenção
Cliente fiel que vem sempre no mesmo dia e hora (ex.: barbearia, toda sexta 18:00) compra um pacote. Hoje o dono marca
cada sessão uma por uma. Ao vender o pacote, o dono escolhe **Agendar depois** (como hoje), **Agendar todas agora** ou
**Horário fixo** (o Bubbly marca sozinho, sem remarcar toda semana). Objetivo: tirar trabalho repetido e garantir a vaga.

## Metas
- Novo passo "Como ficam as sessões?" na venda do pacote (`SellPackageSheet`: ficha, Planos e agendar).
- Agendar todas: lista das N sessões restantes (toda semana, mesmo horário), cada data com situação; data com problema
  mostra sugestões ali mesmo (outros horários livres do dia, ou o dia seguinte). Cria tudo numa transação.
- Horário fixo: dia da semana, horário, repete (toda semana / a cada 2 / a cada 4), prévia das 3 próximas com situação.
- Robô diário mantém marcadas as **próximas 4 semanas** (28 dias) de cada horário fixo ativo.
- Card do horário com selo "↻ fixo"; ações: remarcar/cancelar só este (já existem), Mudar o horário fixo (vale para
  os próximos), Encerrar horário fixo (pergunta "Cancelar também os já marcados (N)?", padrão sim).
- Ficha do cliente: card "Horário fixo" (regra, sessões do pacote usadas, próxima) com Editar e Encerrar; criar horário
  fixo para pacote já vendido.
- Avisos (push) ao dono: "Pacote de X acabou" (Renovar pacote) e "Horário fixo de X bateu" (dia não marcado).

## Regras (aprovadas)
1. Pacote acabou ⇒ horário fixo **continua**; push "renovar?"; próximos entram "a pagar" no preço normal.
2. Cada horário marcado usa 1 sessão do pacote (regra atual `pickSession`). Renovou o pacote do mesmo cliente ⇒ o
   horário fixo passa a usar o pacote novo, e os horários futuros da série ainda sem pacote e sem nada pago ganham a sessão.
3. Data com bloqueio, fora do expediente (dia fechado, horário fora de abre/fecha ou na pausa) ou horário ocupado ⇒
   **não marca** e avisa o dono uma vez (Escolher outro / Pular). Feriado ⇒ só "Confira" na prévia; o robô marca.
4. Horário fixo não pede sinal. Lembrete de 24h e menu 1/2/3 seguem normais.
5. Uma única mensagem WhatsApp ao cliente ao criar (todas as datas). O robô semanal não manda mensagem de agendamento.
6. Mexer em um dia só não muda a série; um dia cancelado não é recriado pelo robô.
7. Encerrar pergunta se cancela os futuros já marcados (padrão sim, sem aviso individual ao cliente).

## Não-metas
- Profissional por horário (Empresa) — fica para a branch do Empresa (coluna nullable não entra agora).
- Horário fixo sem pacote (criar direto na agenda). Só via pacote nesta entrega.
- Mais de um horário fixo ativo por pacote.

## Abordagens consideradas
- **A (escolhida): regra `fixed_slots` + janela móvel de 28 dias criada pelo robô**, como a despesa fixa. Vaga aparece
  ocupada, conflitos aparecem cedo, nada infinito no banco.
- B: criar todas as ocorrências até o fim do pacote ao vender. Não serve para "continua depois do pacote".
- C: horário "virtual" calculado na leitura da agenda. Exigiria mexer em toda leitura da agenda e na regra de conflito.

## Restrições
- Migration nova `0136_fixed_slots` (próxima livre na main em 13/12). Nunca banco de produção; testes em banco `_test`.
- UI só em folhas/diálogos, regra de leveza, fonte ≥16px nos campos, toast Sonner; Órbita só no confirmar do agendar.
- Textos neutros ("o cliente"), pt-BR.

## Deixado ao executor
Nomes internos dos componentes, estrutura exata das folhas seguindo `BookingSteps`/`PackageSheets`.
