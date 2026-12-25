# Equipe · Convite e acesso

Parte da ficha [Equipe](../equipe.md).

## Convite por código: aviso de entrada e convite travado

Migration 0154.

- Ao aceitar o convite (`confirmInvite`), `team/invite-joined.notifyInviteJoined` manda push "{nome} entrou na equipe" a quem tem `team.manage` (dona e gerente, menos quem entrou); nunca lança. O sino mostra o mesmo aviso por 72 h (`joinedAvisos` em `notifications/core.ts`, dados de `listRecentJoins`), só para quem pode `team.manage`.
- Convite com 5 códigos errados (`locked_at`) continua em `listPendingInvites` (traz `lockedAt`) e a Equipe mostra o selo "Convite travado" (`RoleBadge role="locked"`); as ações são as de sempre (Reenviar gera outro convite, Cancelar).
- Testes: `tests/unit/notifications.test.ts`, `tests/db/invite-joined.test.ts`.

## Cadastro completo, convite automático e primeiro acesso

Migration 0143.

- Folha "Novo profissional" (`team/NewProfessionalForm.tsx`) → `actions.addProfessionalFull`: perfil (`professionals.full_name`, `birth_date`, `instagram`, `phone_e164`, `email`, `profession`, `photo`), vínculo (sem marcar `terms_saved_at`), horários (CLT copia o expediente do salão) e convite. Regras puras em `team/profile.ts`. Telefone repetido entre ativos = `PHONE_IN_TEAM`; número do salão = `PHONE_IS_SALON`.
- Convite pelo WhatsApp do salão (`team/invite-send.ts`), fora da transação. A entrega volta pelo webhook (`team_invites.external_id` e `delivery`; `messaging/delivery.applyDelivery`). `InviteResult.tsx`: enviado com tiques, ou "Não chegou" (corrigir número, Abrir WhatsApp, Copiar link). `resendInvite` gera token novo e apaga o anterior.
- Foto: `PhotoPicker` reduz no aparelho; `setProfessionalPhoto` (quem gerencia a equipe ou o próprio); leitura em `/api/equipe/foto/[id]`.
- Primeiro acesso em `/boas-vindas` (`team/setup/ProfessionalSetupFlow.tsx`, `team/setup-actions.ts`): o layout do app manda para lá o papel `professional` com `setup_done_at` nulo (`core.needsSetup`), menos em conta só para consulta. Passos: dados, Pix (grava "Como recebe"; a dona recebe push quando muda), horário e serviços (CLT só leitura), pronto (push "entrou na equipe"). A 0143 marcou quem já tinha login.
- Pendências: serviços por profissional ainda não existem (o passo mostra os do salão, só leitura); o profissional não tem tela para trocar o Pix depois.
- Testes: `tests/db/migration-0143.test.ts`, `team-add-full.test.ts`, `professional-setup.test.ts`, `tests/unit/team-profile.test.ts`, `new-professional-form.test.tsx`, `invite-result.test.tsx`, `invite-mismatch.test.tsx`, `professional-setup-flow.test.tsx`; e2e em `tests/e2e/equipe.spec.ts`.

## Equipe, convite e telas por papel

Migration 0075.

- Tela `/equipe` (`team.manage`: dona e gerente): lista, adiciona, renomeia, desativa e reativa profissionais (`features/team/TeamList.tsx`, `actions.ts`, regras em `core.ts`). Desativar com atendimentos futuros exige destino: passar para outra profissional ou cancelar (o histórico fica); nunca desativa a última ativa (`LAST_PROFESSIONAL`). Atendimentos mexidos são ressincronizados no Google (`syncAppointmentSafe`).
- Convite: `team_invites` (RLS por salão, só o hash do token, vale 7 dias, uso único; `email` opcional: preenchido, só a conta daquele e-mail aceita). Dona convida profissional ou gerente; gerente só convida profissional. Link `/convite/<token>` (público, `proxy.ts` libera `/convite/`).
- **Entrada sempre explícita** (`features/team/invite-accept.ts`): o cadastro nunca põe a conta num salão. Sem login, a página mostra salão e papel e leva ao Google ou ao e-mail (`startInvite` grava o token no cookie httpOnly `bubbly_invite`, 1 h). O convite válido no cookie dispensa ALLOWED_EMAILS (hook `user.create.before` e `/sign-up/email`) e faz o `user.create.after` (`onUserCreated`) não criar estúdio, só isso. Depois do login, `/entrar` (e `requireTenant` de conta sem salão) leva a `/convite/<token>`, que pergunta "Entrar na equipe de <salão>?". **Entrar na equipe** = `confirmInvite` → `acceptInvite` → `accept_team_invite` (confere de novo: existe, não usado, não expirado, e-mail igual, conta sem salão; erros `INVITE_INVALID|EXPIRED|USED|EMAIL|HAS_SALON`). **Agora não** = `declineInvite`: conta sem salão ganha o estúdio próprio (se o e-mail pode usar o app; senão a conta é desfeita). Os dois tiram o cookie. Conta que já tem salão vê `INVITE_HAS_SALON` (uma pessoa, um salão).
- Cuidado: quem cria a conta por e-mail com convite e confirma o e-mail depois de 1 h (cookie vencido) fica sem salão e cai em `/sem-acesso`; basta abrir o link do convite de novo.
- **Login sem estabelecimento** (`/sem-acesso`, fora do layout do app): a dona excluiu a conta (a cascata leva o vínculo da equipe, o login fica) ou o profissional foi desativado (`membership.hasMembershipRow`). Mostra "Criar meu estabelecimento" (`no-access-actions.startOwnStudio`; não aparece para desativado) e "Sair da conta". `requireTenant` e `/entrar` mandam para lá. Nunca mande login com sessão válida para `/login`: o proxy devolve ao app e a tela fica em círculo. Testes: `tests/unit/sem-acesso.test.ts`, `tests/db/delete-account.test.ts`, `tests/e2e/sem-acesso.spec.ts`.
- O vínculo criado pelo convite já nasce com `onboarding_done_at` preenchido: a entrada `/primeiro-acesso` (0053) é a configuração do salão, que já existe; quem entra por convite vai direto à agenda (o tour continua).
- Migration 0075 também cria funções SECURITY DEFINER (search_path fixo, sem PUBLIC, só app_user) para leituras sem salão ativo: `feed_owner_by_token_hash` (feed anônimo), `first_professional_of` (Google), `team_invite_preview`, `accept_team_invite`. `professionals` tem FORCE RLS. A marca "assinado" do feed (`markCalendarFetched`) grava por `withTenant` no salão da dona do link.
- Telas por papel (`features/team/access.ts`, `canOpenPath`): profissional não abre `/financeiro`, `/planos` (sem a chave de ofertas), `/agendamentos`, `/servicos`, `/vagas`, `/ajustes/whatsapp`, `/ajustes/mensagens`, `/ajustes/pagamentos`, `/equipe`, `/recursos` e `/gestao` (`/gestao` vai para `/meus-numeros`; as outras redirecionam via `requireTenantFor` para `/agenda`; TabBar, SideNav e AppMenu escondem o item; Ajustes esconde as linhas em `settings/summary.tsx`). `ServicesCatalog readOnly` continua para quem não edita serviços. Expediente lê e grava a agenda da própria profissional (`ownAgendaId`).
- Calendário da profissional: sem visão de ano (`canOpenYearView`; `?v=ano` redireciona ao mês de hoje e o mês não tem "voltar para o ano"); mês, mini mês e expediente leem só a agenda dela (`loadYearDays(tx, ano, ownAgendaId)`, também em `calendarYear`).
- Painel do desktop da profissional: `loadDashboard(tenantId, date, professionalId)` filtra atendimentos, bloqueios, expediente, próxima cliente, semana e ano por ela; `week`/`month` vêm null (as caixas de números não aparecem) e "Já gastou" some. "Para chamar" só com os retornos cuja última visita foi com ela (`listDueReturns(..., professionalId)`); o sino "não respondeu" só com os atendimentos dela (`listNoReplies(tx, now, ownAgendaId(me))`). Teste: `tests/db/professional-calls.test.ts`. Dona e gerente: igual a antes. Teste: `tests/db/dashboard-professional.test.ts`.
- Pendências da profissional: `listPendencias(tx, now, google, professionalId?)` com `ownAgendaId(me)` na tela `/pendencias` (o "Concluir todos" manda só os ids dela), no cartão do Painel (`loadDashboard`) e no número do menu (`shellStatus(tenantId, professionalId, ownAgenda)` vindo de `menu-data.ts`). Dona e admin chamam sem o argumento e veem o salão todo. O aviso push de pendências (`notifyPendencias`) continua do salão e não vai para profissionais. Teste: `tests/db/pendencias-professional.test.ts`.
- Testes: `tests/unit/invite.test.ts`, `tests/unit/team-access.test.ts`, `tests/db/team-invites.test.ts` (banco descartável `assist_mig0075_test`), `tests/e2e/equipe.spec.ts` (dona adiciona e convida; a profissional confirma o convite e vê só a própria agenda, sem "Todas" e sem Financeiro; a dona segue vendo o salão todo).

## Passo a passo da equipe

Migration 0082.

- `tenant_features.features_seen_at` (abriu ou salvou Recursos, `markFeaturesSeen`), `team_setup_dismissed_at` ("Fazer depois", `team/actions.dismissTeamSetup`, só a dona). A coluna `works_with_team` ficou sem uso: toda conta nova começa no Individual. `salon/features.getSetupFlags`/`setSetupFlags`.
- Regra pura `team/setup-checklist.setupState(facts)`: 7 passos na ordem da prancha (adicionar, convites, horários, papel e vínculo, recursos, calendário, WhatsApp). Convite e vínculo contam as outras profissionais ativas (a dona não se convida nem se paga); horários, todas as ativas (linha em `working_hours`). `show` = dona, plano Empresa, não dispensado e não terminado.
- Leitura `team/setup-checklist-server.teamSetupState(actor)` (difere da assinatura do plano, `teamSetupState(tx)`: `memberships`, plano e Google são lidos fora da transação do salão, regra I1). Gerente e profissional nem consultam; salão individual para antes do Google/WhatsApp.
- Tela: `TeamSetupCard` ("Monte sua equipe", N de 7, próximo em destaque, cada passo abre a tela certa) via `TeamSetupSlot` no Painel (hoje, só dona) e no topo de `/equipe`. Primeiro acesso, passo Salão: "Você trabalha sozinha ou com equipe?" (opcional; sem resposta nada é gravado; `saveOnboardingSalon` campo `team` = `solo` | `team`).
- Testes: `tests/unit/setup-checklist.test.ts`, `tests/unit/team-setup-card.test.tsx`, `tests/unit/entry-salon-team.test.tsx`, `tests/db/setup-checklist.test.ts`, `tests/db/migration-0082.test.ts` (banco descartável `assist_mig0082_test`).

## Em vidro
- Código do convite com uma casa por número; o sexto já confere e o errado limpa o campo. A chave é a de quem abre o convite (`glassEnabled` da conta logada): a prévia pública não devolve o estabelecimento, então por enquanto só aparece com `LIQUID_GLASS=all`.
