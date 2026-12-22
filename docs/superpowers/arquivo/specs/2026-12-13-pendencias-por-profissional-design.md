# Pendências por profissional (design)

**Prancha aprovada (13/12/2026):** `docs/superpowers/arquivo/specs/assets/prancha-pendencias-profissional.html`

## Por quê
No plano Empresa a dona não sabe de quem é cada pendência, e o card ocupa a largura toda com a data pequena. Pedido do usuário (10/12): separar por profissional, mostrar quem atende, card com metade do espaço e data/hora grandes.

## O que muda (página `/pendencias`)
- **Dona/gerente com 2+ profissionais:** um bloco por profissional (Dot na cor dela + nome + "N pendências"). Dentro, os cards de meia largura no desktop (2 por linha, `lg`), 1 por linha no celular. Ordem dentro do bloco: Querem remarcar, Para fechar, Aguardando confirmação, Fora do Google. Profissional ativa sem pendência aparece com "Tudo em dia com a <nome>." Inativa só aparece se tiver pendência. Ordem dos blocos = ordem da Equipe (position).
- **Chips no topo** "Todos N / Ana N / ...": filtro local da página (estado no cliente, NÃO usa o cookie `agenda_p` do Calendário).
- **"Concluir todos"** passa para o cabeçalho de cada bloco ("Concluir os N que já passaram"), só quando o bloco tem 2+ para fechar.
- **Individual, salão com 1 profissional e profissional logada:** sem blocos e sem chips; só a grade de cards de meia largura. "Concluir todos" fica no topo da grade.
- **Card (só em Pendências):** bloco de data à esquerda com dia relativo (Hoje, Amanhã, Ontem, ou dia da semana curto "Seg"), hora grande (~28px, Nunito 900) e "dd/mm". Rosa (svc-rosa) quando já passou ("Para fechar"); lavanda nos demais. Etiqueta do tipo na linha do serviço (Remarcar = wait, Fechar = rosa, Confirmar = lav, Google = azul). Ações iguais às de hoje.
- "Fora do Google" continua com o botão de reenviar de hoje, agora no mesmo bloco de data.

## Não muda
Regras de quais atendimentos são pendência (`listPendencias`), contagem do menu, Agenda e Agendamentos (as props novas do card são opcionais). Sem migration.

## Abordagens consideradas
A (escolhida): bloco por profissional + etiqueta de tipo. B: colunas por profissional (quebra com 5+). C: colunas por tipo + nome no card (não separa por pessoa).
