# Lacunas dos concorrentes: roteiro em ondas

Origem: reclamações de 11 concorrentes (relatório: https://claude.ai/artifact/NDBcBxXHvqYZBjFqCxaE1o). Pedido do usuário (29/12): ter um plano e seguir.

## Objetivo
Fechar, em ordem de risco e de dependência, o que os clientes dos concorrentes mais sofrem e o Bubbly ainda não resolve.

## Abordagens
- Um plano único com os 8 itens: visão completa, mas envelhece antes de chegar no fim e trava tudo nas decisões que faltam.
- **Ondas, um plano por onda (escolhida):** cada onda entra em produção sozinha; o que depende do usuário não segura o resto.
- Só os itens pedidos um a um: menos documento, porém o usuário não quer escolher item a item.

## Ondas
| Onda | Item | Depende de |
| --- | --- | --- |
| feito | Backup diário do banco (PR 610) | |
| 1 | Exportar pacotes, carteira (créditos) e fichas | nada |
| 1 | Monitor externo do app com aviso | nada |
| 2 | Importar serviços e horários futuros de outro sistema | prancha da tela aprovada |
| 2 | Telefone estrangeiro | nada (mexe em muitos pontos, plano próprio) |
| 3 | Link público para duas pessoas ou dois profissionais | prancha aprovada |
| 3 | Agenda offline só de leitura (web e app instalado pelo navegador) | nada (plano 2026-12-31) |
| 3 | Agenda offline no app da loja | obrigatória na próxima versão do app (`docs/modulos/apps-loja.md`) |
| quando houver resposta | Regras de cobrança nos Termos | decisão de reembolso do anual |
| quando houver aparelho | Medir o Liquid Glass em Android simples | celular ou PC com o aparelho |

Fora: página de status pública (ninguém pediu; o monitor já cobre o aviso).

## Onda 1
- **Exportação:** três CSVs novos no mesmo botão "Exportar meus dados": `pacotes`, `carteira`, `fichas`. Só dados do próprio estabelecimento (RLS), mesma permissão de hoje. Vem só quando há conteúdo.
- **Monitor:** workflow agendado do GitHub (repo público, sem custo) chama `/api/health`; falhou 3 vezes seguidas, o job fica vermelho (o GitHub manda e-mail) e, se o segredo `NTFY_TOPIC_URL` existir no GitHub, avisa o celular.
  - Alternativa: serviço externo (UptimeRobot): mais pontual, mas pede conta nova. O agendamento do GitHub pode atrasar vários minutos.

## Não mudar
Sem migration, sem dependência nova, sem tela nova.
