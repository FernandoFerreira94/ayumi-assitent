# Equipe (profissionais e papéis)

**Finalidade:** quem atende no salão e o que cada login pode fazer. Individual = salão com 1 profissional; Empresa = várias. Plano em `docs/superpowers/plans/2026-11-15-pagamentos-planos-empresa.md` (Bloco A).

## Onde está cada assunto

| Vai mexer em… | Abra |
|---|---|
| papéis, gerente, recepção, o que cada login pode | [permissões](equipe/permissoes.md) |
| clientes, agenda, calendários e avisos por profissional | [por profissional](equipe/por-profissional.md) |
| convite, código, cadastro, primeiro acesso | [convite e acesso](equipe/convite-e-acesso.md) |
| vínculo, comissão, como recebe, fechamento, ofertas | [comissão e recebimento](equipe/comissao-e-recebimento.md) |
| tela Equipe, regras, folha, tour | [recursos e telas](equipe/recursos-e-telas.md) |
| e2e, textos neutros, merges antigos | [histórico](equipe/historico.md) |

## Regras que não podem quebrar

- Nunca desativar a última profissional ativa (`LAST_PROFESSIONAL`) ([convite e acesso](equipe/convite-e-acesso.md)).
- O que cada papel pode ver e fazer está em [permissões](equipe/permissoes.md): leia antes de liberar tela ou ação.

## Tabela e papéis (migration 0073)
- `professionals` (`tenant_id`, `display_name`, `color`, `active`, `position`, campos de calendário copiados de `tenants`: `calendar_token_hash`, `calendar_hide_names`, `icloud_calendar_url`). RLS `tenant_isolation`, como as demais. Pode não ter login.
- `memberships.professional_id` aponta para a profissional (null para quem não atende, como admin).
- `memberships.role`: `owner` | `admin` | `professional` (antigo `staff` virou `professional`).
- Uma pessoa, um salão: índice único `memberships(user_id)` (D6). A migration não apaga vínculo: se alguém tiver 2, ela aborta com "pessoa ligada a mais de um salão: resolver antes" e o caso é resolvido à mão.
- Backfill: 1 profissional por salão com o nome da dona (`owner_name`, senão nome do usuário, senão nome do salão).

## Cuidados
- Campos de calendário continuam em `tenants` só até a limpeza; desde a A4 o link .ics, "ocultar nomes" e "assinado" são lidos e gravados em `professionals` (as colunas de `tenants` ficam paradas). O iCloud continua por salão (`icloud_calendars`).
- Novo cadastro sem convite (`team/invite-accept.createOwnStudio`) cria o estabelecimento sem nome (quem pergunta é o primeiro acesso), a profissional da dona (nome dela) e o vínculo de dona já ligado a ela, num comando só. A migration 0077 liga as donas que ficaram sem profissional (cadastros entre a 0073 e esta mudança) à padrão do salão; não toma a profissional de outro login e não apaga nada (teste `tests/db/owner-professional-link.test.ts`).

## Próximas tasks que estendem
- Limite de pessoas pelo plano: feito em 16/12 (`features/billing/seats.ts#assertSeatAvailable`, ver "Vagas pelo plano" em [recursos e telas](equipe/recursos-e-telas.md)).

## Matriz de papéis (segmento 1)
Recepção (quarto papel): ver [equipe/permissoes.md](equipe/permissoes.md#recepção).

| | Dona | Gerente | Profissional |
|---|---|---|---|
| Agenda | todas | todas | só a dela |
| Clientes | todas | todas | as dela (atendeu ou cadastrou); todas com Regras da equipe > "Profissional vê todos os clientes" |
| Serviços | edita, com receita | edita, sem receita (decisão a da prancha) | "Meus serviços": Aluguel edita os próprios; CLT/Parceria só vê |
| Equipe | tudo, com papel, vínculo e mês | nome, cor, horários, convite de profissional | não abre |
| Financeiro, Planos, Pagamentos, WhatsApp, Mensagens | sim | não | não |
| Regras da equipe | sim | não | não |

- Filtro por profissional (`team/ProfessionalFilter`: Painel, Calendário e Vagas): até 3 profissionais são abas (`ui/Abas`); com mais, pílulas que rolam de lado.
