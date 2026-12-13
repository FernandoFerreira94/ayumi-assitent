# Empresa em produção, liberado por conta — design curto (10/12/2026)

## Por quê
Fernando quer o plano Empresa rodando em produção já, mas só para contas que ele liga em Admin > Assinantes > Plano de teste. Abertura para todo mundo em 01/01/2027. O botão Empresa do site segue "Em breve" (PR 411).

## Metas / não-metas / antimetas
- Meta: código da `claude/empresa` na `main`, sem quebrar o Individual; Empresa só para conta com `tenants.billing_test = true`.
- Não-meta: as páginas novas pedidas em 10/12 (agenda por profissional, Equipe, Vagas, Financeiro, Pagamentos etc.) — cada uma terá thread própria.
- Antimeta: um salão comum virar Empresa sem querer; migration rodar em produção sem OK do Fernando.

## Fatos levantados
- `claude/empresa` (9fad072f): 19 commits à frente, 54 atrás da main; o merge de teste dá 75 arquivos em conflito (payments 8, reminders 6, appointments 5, messaging 4…).
- Migrations novas para produção: 0073–0077, 0079–0082, 0100, 0120 (11). O runner (`scripts/migrate.mjs`) aplica por nome o que falta, então números antigos rodam sem problema. 0093 existe nas duas; a versão da main é a mais nova e fica.
- Hoje o salão vira Empresa sozinho ao ativar a 2ª profissional (`createProfessional/activateProfessional`, migration 0079).

## Abordagens
1. **Escolhida:** atualizar a Empresa com a main em etapas (um PR na `claude/empresa`, conflitos resolvidos e testados área por área), depois um PR único para a main com a trava. Resolve conflito em pedaços, CI verde em cada um.
2. Segmento por segmento direto na main: mais conflito, segmentos dependem entre si.
3. Refazer a partir da main: lento, joga fora trabalho pronto.

## Trava (a decisão de produto)
- Uma função só, `empresaLiberado(tenant)`: `billing_test` **ou** data ≥ 01/01/2027 (BRT).
- Sem trava: a tela Equipe não deixa adicionar/convidar profissional e o salão não vira Empresa; o menu e as telas do Empresa não aparecem. Individual fica igual ao de hoje.
- Desligar o Plano de teste de uma conta que já virou Empresa: a decidir pelo builder só como bloqueio de novas profissionais (nada é apagado).

## Etapas
1. Main → empresa num PR, resolvido por área: (a) schema/migrations, (b) payments + wallet, (c) reminders + messaging + bolha, (d) appointments + clients + hours, (e) salon/dashboard/nav/app + testes. CI verde.
2. Trava + testes (unit da função, e2e: conta sem Plano de teste não vê Equipe/convite).
3. PR `claude/empresa` → main. Merge com CI verde, só avisa.
4. Migrations 0073–0120 em produção: comando pronto para o Fernando rodar / liberar.
