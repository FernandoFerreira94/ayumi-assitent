# Agendamentos por profissional + padrão SummaryCard (design)

Data: 13/12/2026 · Plano Empresa · Prancha aprovada: `Projetos\bubbly\prancha-agendamentos-profissional.html` (cópia em /mnt/project-files/agendamentos-profissional/).

## Intenção
Dono e gerente precisam ver os próximos agendamentos separados por quem atende, e os cards de resumo do topo ganham um visual padrão (sem borda, sombra suave, cor mantida) que depois vale para as outras páginas.

## Objetivos
- Celular: chips "Todos · <profissional>…" acima da lista filtram a lista e os 4 cards.
- Tablet/desktop (md, ≥768 px): alternar "Lista | Por profissional". Colunas = profissionais ativos na ordem da Equipe, cor do profissional (fio de 3 px no topo + `Dot`), topo com nº de atendimentos, total do período e linha de sinal (pago ou pedido). Sem nada no período: "Agenda livre / Nada marcado nesse período." Mais de 4 colunas: rolagem horizontal.
- Lista (todas as larguras), com 2+ profissionais e "Todos": cada linha mostra `Dot` pequeno + nome de quem atende.
- Cards, período e busca filtram tudo junto; tocar numa linha abre a mesma folha de hoje.
- Novo `SummaryCard`: fundo branco, sem borda, raio 22 px, sombra 2 camadas, ícone em círculo cheio com ícone branco, rótulo e valor na cor do tom, contador em pílula neutra, valor zero cinza, selecionado = anel 2 px na cor do tom + leve tom no fundo.

## Não objetivos
- Trocar os cards de outras páginas (cada thread de página adota o `SummaryCard`).
- Mexer no `AppointmentCard` (thread Pendências mexe nele).
- Migration (já existem `professionals.color` e `features/team/Dot.tsx`).
- Visão para o profissional (ele não abre /agendamentos).

## Anti-objetivos
- Poluir a tela: no Individual (1 profissional ativo) nada muda além do card novo: sem chips, sem toggle, sem Dot nas linhas.
- Conflitar com `?profissional=&de=&ate=` (Ver atendimentos da Gestão): o filtro novo usa `?quem=`; no modo intervalo fixo não há chips nem colunas.

## Abordagens
1. Filtro e agrupamento no cliente sobre as linhas já carregadas (escolhida: a página já traz até 600 linhas e filtra período/sinal no cliente; zero consulta nova).
2. Filtro salvo no servidor como em Agenda/Calendário (`setAgendaFilter`): mais idas ao servidor e mistura o filtro das telas. Descartada.
3. Colunas também no celular (swipe): descartada no brainstorming (coordenador/recomendação).

## Decidido
- Preferência Lista/Por profissional salva em `localStorage` (`bubbly.agendamentos.view`), padrão "Lista".
- `hideMoney` (gerente no Ver atendimentos) também esconde os totais das colunas.
- Chips com altura mínima 44 px; escolhido fica escuro (`bg-fg text-bg`).

## Fica com o executor
Ícones exatos do toggle (usar os do `Icon` existente), quebras de texto, nomes internos fora dos contratos do plano.
