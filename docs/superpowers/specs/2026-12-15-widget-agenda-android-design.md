# Widget "Próximo horário" (Android): desenho

**Aprovado em 15/12/2026 por Fernando:** direção A, degradê 1 (Suave). Prancha: `Projetos/bubbly/prancha-widget-v2.html`, classe `.suave`; os tamanhos e situações estão desenhados lá na intensidade 2 e valem com as cores da 1.

**Para quê:** ver, sem abrir o app, quem é o próximo cliente, a que horas e quantos ainda faltam hoje.

## O que faz
- Um widget redimensionável: pequeno (2×2), médio (4×2, o padrão) e grande (4×4).
- Só leitura. O toque abre o Bubbly no Painel de hoje (`/agenda`).
- Situações: próximo, em atendimento, último do dia, agenda livre, tudo atendido, sem internet ("Visto às 13h10"), sem login e sem dados.
- Só o primeiro nome. Sem telefone, sem valor. Fora da tela bloqueada.
- Claro e escuro conforme o tema do celular.
- Liga sozinho quando a pessoa entra no app; ao sair, apaga chave e dados do aparelho.

## Fora do escopo
iPhone (espera a conta Apple), tela bloqueada, marcar ou confirmar pelo widget, escolher profissional no widget, push para atualizar na hora, mascote da barbearia (o app das lojas usa a Bolha).

## Caminhos considerados
| Caminho | Ganha | Perde |
|---|---|---|
| **1. Widget busca com chave própria, só leitura (escolhido)** | Atualiza com o app fechado | Precisa emitir e revogar chave |
| 2. O app grava a agenda no aparelho ao abrir | Sem chave nem rota | Agenda envelhece enquanto o app está fechado |
| 3. Push silencioso a cada mudança | Quase imediato | Depende de Firebase e de aviso ligado; mexe em todas as ações da agenda |

Tela nativa: `RemoteViews` em Java, que é a linguagem do projeto. Jetpack Glance exigiria Kotlin e Compose. Agendamento: `JobScheduler` e `AlarmManager`, do próprio Android, sem biblioteca nova.

## Decisões de quem planejou (conferir na revisão)
1. **Fonte:** o Android não carrega a Quicksand de forma confiável em widget. Os textos usam a fonte do celular, em negrito. É a principal diferença visível para a prancha.
2. **Plano Empresa:** login ligado a uma profissional ativa mostra só a agenda dela, inclusive a dona que atende. Dona, gerente ou recepção sem profissional ativa ligada veem o salão todo.
3. **Chave separada (`scope = 'widget'`):** a chave atual da Siri lê o salão inteiro e os valores em `/atalhos/resumo`. Uma profissional não pode ter essa chave no celular.
4. **"Visto às"** aparece quando a última busca tem mais de 60 minutos.
5. Até 3 celulares por login; o quarto desliga o mais antigo.
