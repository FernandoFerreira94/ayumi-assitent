# Ficha da pessoa na Equipe (design curto)

**Data:** 24/12/2026 · **Estado:** caminho A escolhido em 24/12/2026 · **Prancha:** `prancha-ficha-equipe.html` (mesma pasta)

## Intenção
A ficha (`TeamProfile.tsx`) deve mostrar em uma olhada quem é a pessoa, como está o mês e o que dá para fazer. Hoje o gráfico toma a tela mesmo sem histórico, e o cadastro e as ações ficam no fim.

## O que o código mostra hoje
- O gráfico sempre aparece, mesmo com um mês só de movimento (caso do print).
- Com uma pessoa ativa só, a linha "média da equipe" fica escondida atrás da linha da pessoa.
- Com uma pessoa ativa só, "Ver na Gestão" leva a dona ao Financeiro: `/gestao` redireciona quando `activePros < 2`.
- "Agendar" só existe em duas colunas (`onBook` depende de `wide`). O telefone já chega em `t.phone`, mas não é usado na ficha.
- "Clientes dela" e "Ela recebe um aviso" fogem da regra de texto neutro.

## Caminhos
- **A. Resumo e lista (recomendado):** ações, um cartão do mês, cadastro em lista agrupada. Tudo em uma rolagem curta.
- **B. O dia primeiro:** abre com os horários de hoje. Repete o Calendário, empurra o cadastro e exige leitura nova no servidor.
- **C. Duas abas:** a mais curta, mas editar pede um toque a mais.

## Regras do caminho A
1. **Cabeçalho:** foto ou iniciais, nome, uma linha com o vínculo (a dona vê "Você · Responsável") e o estado de agora. "0 hoje" vira "Sem horários hoje".
2. **Convite pendente:** faixa logo abaixo do cabeçalho, com "Reenviar". Sem convite, "Convidar".
3. **Ações:** Agendar em destaque, também no celular (fecha a ficha e abre o agendar com a pessoa escolhida). WhatsApp só com telefone salvo. Mais: "Ver na Gestão" (só com 2 ou mais pessoas ativas) e "Desativar". Na própria dona aparece só Agendar. Pessoa desativada: sem Agendar, com "Reativar".
4. **Mês em um cartão:** valor grande, atendimentos com a variação quando há mês anterior, recebido quando o valor grande é acerto, ocupação. Sem atendimento e com valor zero, o cartão some. A gerente vê o cartão sem o valor.
5. **Barras dos 6 meses:** só com 2 ou mais meses com movimento. Embaixo, em uma linha de texto, a colocação no mês ("2º da equipe", pedida em 13/12) e a média da equipe, só com 2 ou mais pessoas ativas.
6. **Cadastro:** uma lista só, com ícone de fundo cheio e seta. Horários mostram os dias ("Seg a sex"). Clientes viram uma linha que abre o bloco atual em folha.
7. **Permissões:** iguais às de hoje. A gerente não vê nenhum R$, vínculo, como recebe ou clientes.

## Liquid Glass
- Peças já aprovadas que servem aqui: Button Group nas ações, Menu em "Mais" e Swatches na cor. Swatches é o único aprovado para esta tela; os outros dois foram aprovados em telas parecidas e entram aqui como proposta.
- Fora: Photo Card (já recusado) e Progress (só meta e mensagens).
- A ficha nova sai primeiro com o visual de hoje, para todos. As peças de vidro entram na etapa 4 do Liquid Glass, atrás da chave por conta. O layout é o mesmo com a chave ligada ou desligada.

## Fora do escopo
Trocar a foto pela ficha, mudar regras de comissão ou permissões, mexer na lista da Equipe.

## Impacto
`team/TeamProfile.tsx`, `TeamChart.tsx`, `TeamList.tsx`, `ProClientsBlock.tsx`, `overview.ts`, testes `team-list-overview`, `team-overview` e `e2e/equipe`, ficha `docs/modulos/equipe/recursos-e-telas.md` e guia do suporte. Sem migration, sem dependência nova.

## Depois da escolha
Plano de execução com `superpowers:writing-plans`; o código só começa com o plano aprovado.
