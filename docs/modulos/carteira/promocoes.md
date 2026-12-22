# Carteira · Promoções e descontos

Parte da ficha [Carteira](../carteira.md).

## Promoções: período, limite e vários serviços

- **Migration 0052:** `package_templates.starts_on/ends_on` (vende só no período), `max_clients` ("as N primeiras": 1 por cliente, esgota no limite), `service_ids uuid[]` (1 a 30 serviços; `service_id` = referência do preço, o mais caro: `rules.referenceService`). `client_packages.service_ids` guarda a cópia. Índice `client_packages_template`.
- **Venda** (`sellPackage`, dentro do `lockTenant`): recusa com `scheduled`/`ended`/`sold_out`/`already_bought` → erros `PROMO_*`. Situação: `rules.promoStatus`; linha "De 01/12 a 31/12 · 12 de 30 clientes": `rules.promoLine`. A folha de venda só mostra os valendo (`status === "running"`).
- **Uso:** `pickSession` aceita qualquer serviço do pacote; no agendamento a sessão cobre 1 serviço (o mais caro entre os agendados que o pacote cobre).
- **"Como funciona"** (`WalletRulesSheet` + `rules.walletGuide(policy)`): 3 passos (agendou → crédito/pacote → concluiu), "E se…" (resultado de cada situação em selo) e 3 lembretes, com a política do salão. Em Ajustes > Pagamentos (topo) e no Financeiro ("Pagamentos das clientes").
- **UX (19/11):** Ajustes > Pagamentos em abas "Regras" | "Pacotes e promoções" (`PaymentsTabs`, `?aba=pacotes` abre a segunda); textos curtos. Criar pacote = passo a passo de 3 telas (tipo → serviços e sessões → promoção opcional) com resumo (preço, economia, validade). Pacotes em cartões com selos (`PackageChips`: sessões, serviços, economia, até dd/mm, vagas, Agendada/Encerrada/Esgotada), também na venda.

## Desconto em % ou R$, nome e texto para divulgar

- **Pacote de sessões:** o preço pode ser dado como **desconto em %**, **desconto em R$** ou **preço final** (`priceMode` na ação). Com desconto, o preço = sessões × serviço de referência − desconto (`rules.packagePrice` com `discount`, `applyDiscount`); o banco guarda só o `price_cents` final (sem migration). Prévia "De R$ 180 por R$ 144 · −20%" (`offPct`).
- **Nome da promoção** opcional com sugestões (Natal, Black Friday…; `NameField`); sem nome, `rules.autoPackageName`.
- **Texto pronto** (`promo-text.ts`, puro): `promoText(facts, salão, "status" | "message")` usa só dados que existem (nome, oferta, de/por, período, vagas que restam, validade, endereço e Instagram do salão). `packageFacts` monta os fatos; `views.templateView` já entrega `facts`. UI: `ShareText.tsx` (`ShareTextPanel` editável + Copiar/Compartilhar; `ShareTextSheet` = botão "Divulgar" no cartão). Ao criar, a folha vira "Pacote criado!" com o texto.
- **Cartão:** preço grande com o cheio riscado e −%; `CapBar` "N de M compraram · restam X" com barra.

## Promoção de desconto no agendamento e pausar

- **Migration 0054:** `promotions` (nome opcional, `discount_kind` pct|brl + `discount_value`, `service_ids`, `starts_on/ends_on`, `max_clients`, `paused`, `ended_at`; RLS; app só pode UPDATE em `paused`/`ended_at`), `appointments.promotion_id` (FK composta) e `package_templates.paused`.
- **Ex.:** "as 30 primeiras clientes que agendarem ganham 20% em Esmaltação". Usos = clientes distintas com atendimento **não cancelado** com a promoção (cancelar libera a vaga). 1 por cliente.
- **Aplicar** (`insertAppointment`, dentro do `lockTenant`): só com `usePromotion` (a folha manda quando o selo está ligado), sem desconto digitado e sem sessão de pacote (não somam). `promotions.pickPromotion` escolhe a de maior desconto que vale hoje, cobre algum serviço, a cliente não usou e tem vaga. O desconto é gravado em **R$** (`discount_kind = 'brl'`) só sobre os serviços da promoção. Trocar o serviço na edição tira o desconto e a promoção (a vaga volta). Corrida coberta pelo lock (teste em `tests/db/promotions.test.ts`).
- **Passo "Qual serviço?" (08/12):** `loadRunningPromotions(clientId)` recarrega ao trocar de cliente e já tira a promoção que ela usou (`promotions.promotionIdsUsedBy`). O cartão do serviço mostra "Promoção −20% · restam X de Y" com preço de/por, já aplicada; serviço com pacote ativo mostra só o pacote (não somam). Servidor segue sendo a palavra final (`pickPromotion`).
- **Base do desconto (08/12):** promoção em % com valor adicional digitado ganha a escolha "Só o serviço" (padrão) ou "Serviço + adicional" no "Tudo certo?". Campo `promotionOnExtra` no form, `BookingInput.promotionOnExtra`, `promotionOffCents(p, booked, extraCents)`; o desconto continua gravado em R$ (sem migration) e nunca passa da soma dos serviços. Promoção em R$ ignora a escolha.
- **Folha de agendar** (`BookingSteps`, passo "Tudo certo?"): carrega `loadRunningPromotions`, mostra "Natal: −20% · −R$ 9,00 neste agendamento · restam 18 de 30" com interruptor "Usar a promoção"; toast "Promoção X aplicada" com "N de M já usaram".
- **Controle** (Ajustes > Pagamentos > Pacotes e promoções, `DiscountPromos.tsx`): cartões com −%, situação (Valendo, Agendada, Pausada, Esgotada, Encerrada), barra "N de M usaram · restam X", "o que acontece" em uma frase, Divulgar, Pausar/Retomar, Encerrar (confirma; fica em "Encerradas"). Pacotes ganharam Pausar/Retomar a venda (`promotionControlAction`, erro `PROMO_PAUSED` na venda).
- Regras puras em `promotion-rules.ts` (`promotionStatus`, `promotionOffCents`, `bestPromotion`, `promotionFacts`, `parsePromotionDraft`).
- Limite conhecido: reativar um atendimento cancelado não reconfere a vaga (pode passar 1 do limite).

## Presente de aniversário e promoção

- O presente de aniversário **não soma** com promoção, sessão de pacote nem desconto digitado: a promoção (`pickPromotion`) e o pacote (`pickSession`) têm prioridade e, quando um deles aplica, o presente fica livre para o próximo horário. Quem desligou a promoção na folha pode usar o presente.
- Guardado como desconto em R$ do atendimento (`discount_cents`), então Financeiro, extrato e pizza enxergam o preço já descontado sem regra nova. Cancelar/faltar devolve o presente (`birthday_gifts.appointment_id` = null). Sem lançamento no extrato `client_ledger`.
- Detalhes em [agenda.md](../agenda.md) e [clientes.md](../clientes.md).
