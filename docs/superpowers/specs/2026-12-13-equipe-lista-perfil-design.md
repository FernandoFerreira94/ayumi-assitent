# Equipe: lista com resumo + perfil do profissional (design curto)

**Data:** 13/12/2026 · **Branch base:** `claude/empresa` (nunca main) · **Prancha aprovada:** variação **B** de `prancha-equipe-perfil.html` (PC: `Projetos\bubbly\`).

## Intenção
A dona quer ver cada profissional na própria lista da Equipe, sem precisar clicar, e ao tocar ter tudo da pessoa num lugar só: posição, editar, adicionar e um gráfico. Hoje a lista/tabela só tem papel, vínculo e valores do mês, e a folha é um formulário longo.

## Escolhido: B (lista com resumo + perfil sempre aberto)
- **Desktop (md+):** duas colunas. À esquerda, a lista (largura ~410px) com uma linha por pessoa; à direita, o perfil de quem está selecionado, sempre aberto (sem overlay). Começa com o primeiro da lista ou `?p=<id>`. Clique troca a pessoa.
- **Celular:** lista (uma linha por pessoa, 2 linhas de texto) e, ao tocar, a folha do perfil (vaul, como hoje).
- Alternativas descartadas: A cartões (ocupa muito com 10+ pessoas), C ranking (risco de competição ruim).

## Linha da lista
Bolinha com iniciais na cor · nome (+ selo só se Gerente ou Convite pendente) · vínculo (só dona) · **agora** (Atendendo · <cliente> até HH:mm / N hoje · livre às HH:mm / Folga hoje / Ainda sem acesso ao app / Desativado) · à direita: valor do mês (a pagar em roxo; dona sem saldo = recebido) + "N atend." + barra de ocupação %.
Gerente que não atende: linha simples "Recepção · não atende" com selo Gerente. O cartão "Gerentes" de hoje vira o link "+ Convidar gerente" embaixo da lista (convite pendente de gerente aparece como linha com "Cancelar").

## Perfil
1. Cabeçalho: bolinha grande, nome, selo, "vínculo · Nº em atendimentos no mês", agora; botão "Agendar" (abre o agendar com o profissional escolhido) só no desktop.
2. Números: **A pagar em <mês>** grande (ou Recebido para a dona/sem comissão), Atendimentos com ▲/▼ x mês anterior, Recebido, Ocupação com barra.
3. Gráfico: atendimentos concluídos nos últimos 6 meses (linha cheia na cor do profissional) contra a média da equipe (tracejado), SVG nativo, sem dependência. Link "Ver na Gestão ›" (`/gestao`).
4. Cadastro: seções Nome e cor, Horários, Papel, Vínculo, Como recebe (cada uma com resumo + "Editar", que abre a folha atual de edição já posicionada na seção) e "Desativar <nome>".

## Regras
- **Posição** = colocação no mês corrente por atendimentos concluídos, entre profissionais ativos (empate = mesma posição). Não é cargo (cargo seria campo novo; fora do escopo).
- **Gerente** vê tudo sem nenhum R$ (o servidor não manda centavos; valores e "A pagar" somem). Profissional não abre `/equipe` (igual hoje).
- Comissão desligada: sem "A pagar"; dona vê Recebido.
- Sem migration, sem tabela nova. Números vêm das mesmas regras da Gestão (`proStats`, `occupancy`/`openMinutes`) e de `loadCommissions`.
- Equipe não repete a Gestão: período/fechamento/exportar continuam lá.
- Regras do app: sem página para ação, fonte ≥16px nos campos, loading/erro/sucesso visíveis, regra de leveza.

## Fora do escopo
Cargo/função, reordenar a equipe, filtro por período no perfil.

## Deixado ao executor
Espaçamentos finos, ícones das seções (usar `Icon` existente), textos de estado vazio (ex.: "Sem atendimentos ainda").
