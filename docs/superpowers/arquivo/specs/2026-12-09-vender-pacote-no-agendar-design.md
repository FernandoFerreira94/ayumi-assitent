# Vender pacote no passo "Qual serviço?" do agendamento (design curto)

Data: 09/12/2026 · Status: aguardando aprovação · Depende do plano `docs/superpowers/arquivo/plans/2026-12-08-venda-pacote-link-agendado.md` (Tarefas 2 e 7).

## Intenção

A recepção está marcando um horário e a cliente ainda não tem pacote. Se existe um pacote à venda que cobre o serviço escolhido, ela deve ver isso **no momento em que escolhe o serviço** e poder vender ali, sem sair do agendamento. O horário que está sendo marcado vira a 1ª sessão do pacote.

## Objetivos

- No passo "Qual serviço?", cada serviço coberto por um pacote **à venda e valendo** (`status === "running"`, não pausado, com vaga, que a cliente ainda não comprou se for "1 por cliente") mostra um selo discreto: "Pacote à venda · nome · N sessões · R$ X".
- Tocar no selo abre a mesma folha "Vender pacote" (`SellPackageSheet`), já com a cliente e esse pacote escolhidos. A forma de pagamento é a da folha: Pix/na hora, ou link enviado agora ou agendado (Tarefa 7 do plano).
- Ao vender, a folha fecha, os pacotes da cliente recarregam (`loadClientPackages`, mesmo `onSold` de hoje) e o cartão do serviço passa a mostrar "Pacote ativo", como já acontece com quem comprou antes. O horário usa a 1ª sessão.
- **Venda por link ainda não paga (decisão do usuário, 09/12: opção A):** o horário é marcado normalmente e segura a 1ª sessão do pacote pendente. A sessão vira paga quando o link é pago (regra das Tarefas 2 e 5 do plano).

## Fora do escopo / anti-objetivos

- Não criar caminho novo de venda no servidor: a venda continua sendo a do `sellPackage` (com o link do plano), e o agendamento continua no `insertAppointment` / `pickSession`.
- Não poluir o cartão do serviço: um selo por serviço (o pacote mais vantajoso se houver vários; os outros aparecem na própria folha), seguindo a regra de leveza visual.
- Sem cliente escolhida (agendamento ainda sem "Para quem?"), o selo não aparece.
- Promoção e pacote não somam: com pacote vendido, a promoção some do cartão, como hoje.

## Abordagens

1. **Selo no cartão do serviço que abre a folha de venda já existente** (escolhida). Reaproveita `SellPackageSheet` e o recarregar que já existe no "Tudo certo?" ("Sem pacote ativo. Oferecer um pacote?"). Precisa só de: carregar os pacotes à venda no agendar, um selo no cartão e a folha aceitar um pacote pré-escolhido. Venda e horário ficam em duas ações: se o horário não for salvo, a venda continua válida (a cliente fica com o pacote), o que é aceitável.
2. **Vender dentro do `insertAppointment`** (atômico, numa ação só). Rejeitada: duplica a lógica de venda e de link no caminho do agendamento e cresce muito o diff, sem ganho para o usuário.
3. **Só filtrar a oferta que já existe no "Tudo certo?"**. Rejeitada: não atende o pedido, que é ver a oferta ao escolher o serviço.

## Decidido

- Opção A para link não pago (usuário).
- Abordagem 1 (recomendação aceita pelo usuário: "sua recomendação").
- A oferta atual do "Tudo certo?" continua.

## Fica para quem implementar

- Como carregar os pacotes à venda no agendar (ação nova enxuta ou reaproveitar a listagem da folha), recarregando ao trocar de cliente, como `loadRunningPromotions`.
- Critério de "mais vantajoso" quando houver mais de um pacote para o serviço (sugestão: maior economia por sessão).
- Texto exato do selo e ícone (`ticket`), seguindo as skills `webcode-*`.

## Encaixe no plano

Vira a **Tarefa 9** do plano de 08/12, depois da Tarefa 7 (folha com link). Testes: selo aparece só com pacote valendo que cobre o serviço e cliente escolhida; tocar abre a folha com o pacote escolhido; após vender, o cartão mostra "Pacote ativo" e o resumo usa a sessão.
