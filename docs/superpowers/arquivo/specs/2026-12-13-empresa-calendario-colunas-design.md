# Empresa: Calendário e Painel por profissional (desenho aprovado 13/12/2026)

Prancha aprovada: `Projetos\bubbly\empresa-calendario\prancha-calendario-colunas.html` (cópia em `/mnt/project-files/empresa-calendario/`).

## Por quê
No plano Empresa a dona/gerente precisa ver o estabelecimento inteiro de uma vez, por profissional, e ninguém pode agendar serviço ou horário errado para a profissional.

## O que muda
1. **Dia em colunas (tablet/desktop, ≥768 px, "Todas" com 2+ profissionais ativas, dona/gerente):** abaixo de Bloquear/Agendar, uma coluna por profissional ativa na ordem da equipe. Cabeçalho fixo: avatar na cor dela, nome, "N hoje". Hora fixa à esquerda. Fora do expediente dela a coluna fica hachurada. Tocar no vazio de uma coluna abre o agendar com ela e o horário marcados. Bloqueio do estabelecimento todo (`professional_id` null) e a pausa ocupam todas as colunas.
2. **Cor da profissional:** card do agendamento usa a cor da profissional (fundo e faixa) no Empresa; no Individual segue a cor do serviço. Sem cor salva, cor pela posição (lav, rosa, verde, azul, mel, lilas).
3. **Largura:** coluna mínima 220 px. 1 profissional = largura de hoje; 2 = até ~900 px; 3+ = largura toda; passou disso, rola de lado com a hora fixa. Painel: com mais de 3 profissionais a coluna lateral desce para baixo da agenda.
4. **Pontinhos:** faixa da semana e mini-mês do Painel mostram uma bolinha por profissional com atendimento no dia, na cor dela (até 4).
5. **Celular:** sem colunas. "Todas" = lista do dia (hora, cliente, serviço · situação, "● Nome" na cor), tocar abre a folha do agendamento. Chip de uma profissional = grade de hoje na cor dela.
6. **Arrastar para outra coluna** troca a profissional, com pergunta antes ("Passar para Bia?"); o servidor confere conflito na agenda dela.
7. **Bloquear (Empresa):** chips "Estabelecimento todo | cada profissional"; vem marcada a do filtro.
8. **Novo agendamento:** Cliente → **Profissional** (passo novo, só com 2+) → Serviço (só os dela, preço/tempo dela) → Quando (horários livres dela) → Conferir. Cliente com histórico: a profissional mais frequente nos últimos 10 atendimentos não cancelados vem marcada com "Atende ela" (empate = a mais recente). Cliente nova: ordem da equipe. Partindo da coluna, profissional e horário já vêm marcados.

## Fora deste trabalho (outras threads)
- Vínculo serviço↔profissional, preço/tempo por profissional e "Meus serviços" de aluguel: thread "Serviços por profissional", que expõe `servicesForProfessional(tx, professionalId)` → `{ id, name, priceCents, durationMin, bufferMin, color, priceFrom, ownedByProfessional }[]`.
- Plano/pacote interno da profissional: thread "Planos e promoções por profissional".
- Páginas Agendamentos, Pendências, Equipe etc.

## Abordagens consideradas
- Colunas também no celular com rolagem lateral: descartada (110 px por coluna, card ilegível).
- Colunas como componente novo separado do `AgendaDay`: descartada (duplicaria arrastar, folhas e agendar). Escolhida: `AgendaDay` ganha modo equipe, com a posição vinda de uma função pura nova.

## Restrições
Base `claude/empresa`, nunca main. Sem migration (cor e `professional_id` já existem). Visual leve, ação em folha/diálogo, Quicksand/Lavanda, fonte de campo ≥16 px. Um Sonnet executa e roda tsc/lint/testes; sem segundo revisor.
