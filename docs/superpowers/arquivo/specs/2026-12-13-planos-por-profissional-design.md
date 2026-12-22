# Planos por profissional (Empresa) · design

Aprovado pelo usuário em 13/12/2026 (opção B + prancha `prancha-planos-profissional.html`, cópia em `/mnt/project-files/planos-profissional/`).

## Por quê
No Empresa, a dona quer fazer pacote ou promoção que valha só para uma profissional (encher a agenda de quem é nova, por exemplo). A parceira ou quem aluga a cadeira quer ter as próprias ofertas, sem misturar com as do salão. Quem pode criar depende do contrato dela.

## Regras (decididas)
1. **Escopo da oferta.** Pacote (`package_templates`) e promoção (`promotions`) valem para o "Salão todo" (padrão, igual a hoje) ou só para as "Profissionais escolhidas" (1 ou mais). O pacote vendido (`client_packages`) guarda uma cópia do escopo, como já faz com nome e serviços.
2. **Uso.** A sessão de pacote e o desconto de promoção só entram quando o atendimento é com uma profissional do escopo. Em qualquer outro caso o serviço é cobrado normal, e a sessão fica guardada.
3. **Agendar.** Se a cliente tem pacote e a profissional escolhida não está no escopo, o grupo "Pacote da cliente" mostra o selo "Só com Bia", o aviso "Este pacote vale só com a Bia. Com a Ana o serviço é cobrado normal e a sessão fica guardada." e o botão "Trocar para a Bia". Uma promoção fora do escopo não aparece.
4. **Chave do contrato.** `professionals.can_own_offers`, com o texto "Pode criar os próprios pacotes e promoções". O padrão vem do vínculo: ligada para `partner` e `rent`, desligada para `employee`. Só a dona muda (`team.terms`). Quando o vínculo é trocado e a chave nunca foi mexida, ela segue o padrão do novo vínculo.
5. **Profissional com a chave ligada.** Ela abre `/planos` em modo próprio, com as abas "Ofertas" e "Minhas clientes":
   - Em "Ofertas", cria, edita, pausa, encerra, divulga e vende as ofertas dela. O escopo é sempre `[ela]` e não aparece o passo "Para quem?".
   - Também em "Ofertas", vê as do salão só para consulta, sem preço. As de outras profissionais não aparecem.
   - "Minhas clientes" lista só as clientes com pacotes dela.
6. **Profissional com a chave desligada.** `/planos` continua fechado para ela, como hoje.
7. **Desligar a chave** pausa as ofertas que têm só ela no escopo e foram criadas por ela. Nada é apagado, e as sessões já vendidas continuam valendo.
8. **Profissional desativada.** As ofertas com só ela no escopo são pausadas. As sessões já vendidas seguem o destino que a Equipe já pede ao desativar: se os atendimentos passaram para outra profissional, essa profissional entra no escopo dos `client_packages` dela.
9. **Dona.**
   - Vê tudo. Na lista do `/planos` entra o filtro por profissional (Todas, Salão todo, uma por profissional), com a bolinha `Dot`.
   - Cada cartão mostra um selo: "Salão todo", "Só com Bia" ou "Bia e Ana".
   - Quando a oferta foi criada por uma profissional, o cartão mostra "criado pela Bia".
   - O botão do topo "Vender pacote" vira "+ Criar oferta".
10. **Criar (dona).** O passo "Para quem?" entra depois do tipo e antes dos serviços, com as opções "Salão todo" e "Profissionais escolhidas" (lista com caixas de marcar). Os serviços listados são a união de `servicesForProfessional` das escolhidas; o preço de referência é o efetivo da profissional quando é uma só. A promoção usa o mesmo passo. Se o salão tem só 1 profissional ativa, o passo não aparece.
11. **Gerente (`admin`)** continua sem `/planos`.
12. **Individual.** Nada muda.
13. **Comissão.** Nenhuma regra nova: a sessão já entra pelo valor dela na conta de quem atendeu.
14. **Link online e lista de espera.** Usam a mesma regra de uso, porque passam pelo `insertAppointment`.

## Abordagens consideradas
- A) Só a dona cria, com escopo. É simples, mas deixa quem aluga a cadeira dependente da dona.
- **B) Dona + profissional por chave no contrato (escolhida).** Dá controle sem configuração caso a caso.
- C) Direto pelo vínculo, sem chave. É rígido.

## Dados
Uma migration nova, com o próximo número livre na hora da execução (≥ 0136; conferir main e claude/empresa). Ela é idempotente e não apaga nada:
- `package_templates.professional_ids uuid[] NULL`, `promotions.professional_ids uuid[] NULL`, `client_packages.professional_ids uuid[] NULL` (null = salão todo).
- `package_templates.created_by_professional_id uuid NULL` e `promotions.created_by_professional_id uuid NULL`, com FK composta com `tenant_id`, no padrão das outras.
- `professionals.can_own_offers boolean NULL`. Null significa "segue o vínculo"; o valor efetivo vem de `canOwnOffers(bond, flag)`.
- Ofertas que já existem ficam null = salão todo, ou seja, o comportamento de hoje.
- O GRANT de UPDATE do app inclui `professional_ids` nos modelos e `client_packages.professional_ids` (para a regra 8).

## Depende de
- `servicesForProfessional(tx, professionalId)` da thread "Serviços por profissional": devolve os serviços do salão que ela faz mais os próprios dela, com `priceCents`/`durationMin` efetivos. Se ainda não estiver na base, usar `services` ativos (todos) atrás do mesmo nome de função local `offerServices` e trocar depois.
- A migration só roda com liberação do usuário (`.claude\liberar-migrations`).

## Fora
- Não muda para onde vai o dinheiro da venda (`payout_to`). Isso fica com a thread "Pagamentos da equipe".
- O horário fixo recorrente é da thread "Planejar horário fixo nos planos". Esta regra de escopo vale para os atendimentos que aquela thread criar.
