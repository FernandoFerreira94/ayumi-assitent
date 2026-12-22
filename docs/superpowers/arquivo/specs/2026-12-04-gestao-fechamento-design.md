# Desenho: Segmento 2 do Empresa (menu por intenção, Gestão, Meus números e fechamento da equipe)

> Data: 04/12/2026. Branch base: `claude/empresa` (squash 5d65759, main até #310 já juntada).
> Prancha aprovada: `Projetos\bubbly-auditoria\prancha-gestao-v2.html` (cópia em `/mnt/project-files/gestao-empresa/seg2/`).
> Fonte canônica do plano Empresa: Notion "Plano Empresa e agendamento online". Desenho geral: `docs/superpowers/arquivo/specs/2026-12-02-salao-empresa-agendamento-online-design.md` (§7 é substituído por este documento).
> Marcas: **[decidido]** = Fernando decidiu; **[call]** = decisão do Opus, pode ser corrigida.

## 1. Por que

O sistema cresceu e Ajustes virou depósito: conexões, regras do atendimento e governo do salão juntos. No plano Empresa a dona precisa **governar a equipe** (quanto cada uma produziu, quanto pagar, onde sobra horário) e **fechar o pagamento** de cada período com registro, comprovante e relatório para a profissional. Praticidade e automação são o diferencial: o sistema já sabe tudo o que cada profissional fez, então o fechamento tem de sair quase pronto.

Regras de visual: leveza (mostrar só o que é relevante, componente flutuante, número importante grande e com cor, nunca página para ação, sempre folha/diálogo).

## 2. Objetivos, não objetivos e anti-objetivos

**Objetivos**
- Menu separado por intenção: Ajustes = configurar uma vez; grupo Gestão = acompanhar e decidir. **[decidido]**
- Página Gestão enxuta, sem abas, só com o que o Financeiro não mostra. **[decidido]**
- Meus números para a profissional. **[decidido]**
- Fechamento do período com forma de recebimento, marcação de pago, comprovante opcional, recibo e relatório enviado à profissional. **[decidido]**
- Exportar (PDF e planilha). **[decidido]**

**Não objetivos (fora deste segmento)**
- Pagar a profissional pelo sistema (Pix automático, split do Mercado Pago). Aqui só se **registra** o pagamento feito fora.
- Folha de pagamento CLT, encargos, holerite oficial, NFS-e.
- Exceção de comissão por serviço.
- Plano Individual: nada muda além do menu.

**Anti-objetivos (falha mesmo funcionando)**
- Repetir na Gestão o que o Financeiro já mostra (faturado por semana, pizza de serviços, sinais).
- Tela poluída: mais de um número grande, cartões sem nada a dizer, abas.
- Qualquer valor em R$ chegar ao navegador da gerente ou da profissional (de outra pessoa) — a trava é no servidor.
- Fechamento que muda depois de fechado (contabilidade suja).
- Quebrar quem já usa (main/produção intocadas até validação local).

## 3. Restrições
- Nada vai para main/produção antes da validação local do Fernando. PRs apontam para `claude/empresa`.
- `.env.local` = produção, nunca usar. Testes só em bancos `_test`.
- Migrations versionadas, só aditivas, nunca apagar dados. **[call]** Numeração do segmento 2: **0100–0109**. A `claude/empresa` está em 0087, mas a main já tem até 0091 (#326) e segue crescendo; quando a main for juntada de novo, não pode haver colisão. O runner aplica por nome, buraco não importa.
- Sem dependência nova se a plataforma resolve: PDF = página de impressão (`window.print`, "Salvar como PDF" no iPhone/Android/desktop); planilha = CSV (padrão do `perfil` > Baixar meus dados).
- Execução: Opus fez desenho e prancha; um subagente **Sonnet** implementa cada task com TDD; **outro Sonnet** revisa. **[decidido]**
- e2e rodam no PC do Fernando (porta 3100, Postgres docker 55440, `assist_test`).

## 4. Abordagens consideradas
1. **Separar por intenção (escolhida)**: Equipe e Recursos saem de Ajustes para o grupo Gestão; página Gestão nova e enxuta; Meus números para a profissional. Custo: mexer no menu e redirecionar `/ajustes/equipe` e `/ajustes/recursos`.
2. Página Gestão com abas (Visão geral, Equipe, Recursos, Relatórios): um item só no menu, mas abas escondem coisas e a página incha.
3. Sem página nova (Financeiro ganha visão por profissional): menor trabalho, mas o Financeiro incha e a gerente fica sem visão.

O Fernando escolheu a 1 em 04/12.

## 5. Divisão em duas entregas **[call]**
- **2A — Menu, Gestão, Meus números, Exportar.** Só leitura (sem tabela nova, exceto nada). Pode ser validada sozinha.
- **2B — Fechamento e pagamento da equipe.** Tabelas novas, comprovante, recibo, aviso.
Cada uma é um PR para `claude/empresa`, com e2e no PC antes de juntar.

## 6. 2A — Menu por intenção

### 6.1 Grupos (`components/nav/nav-items.ts`, `AppMenu`, `SideNav`)
| Grupo | Itens (dona) |
|---|---|
| Início | Painel, Pendências |
| Agenda | Calendário, Agendamentos, Vagas |
| Gestão | **Gestão** (nova), **Equipe** (de Ajustes), **Recursos** (de Ajustes), Clientes, Serviços, Financeiro |
| Conta | Ajustes, Planos (sai do grupo Gestão) |

- Profissional: o grupo Gestão se chama **"Meu trabalho"** e tem **Meus números** e Clientes. **[decidido]**
- Gerente: Gestão (sem R$), Equipe, Clientes, Serviços. Sem Recursos, Financeiro, Planos (regra atual de `access.ts`).
- **Selo "Admin"** fixo nos itens que só a dona vê (Recursos, Financeiro, Planos), só em salão com 2+ profissionais ativas (no Individual tudo é dela, o selo não diz nada). Sem selos "novo"/"mudou". **[decidido; leitura do Opus de "coloca um admin", a confirmar na revisão da tela]**
- Individual (1 profissional ativa): **sem** item Gestão; Equipe continua no menu como porta para crescer. Gestão aparece quando há 2+ profissionais ativas. **[decidido]** A regra é a **contagem atual de ativas** (não `tenants.plan`, que só sobe): desativar a 2ª esconde Gestão e o selo Admin. Contagem vem junto do `shellStatus`/menu-data, sem consulta extra por tela. **[call]**
- TabBar do celular não muda.

### 6.2 Rotas
- Novas: `/gestao` (dona e gerente), `/meus-numeros` (só profissional; dona/gerente que abrirem vão para `/gestao`).
- Movidas: `/ajustes/equipe` → `/equipe`, `/ajustes/recursos` → `/recursos`. As antigas redirecionam (308) para não quebrar link, push e passo a passo "Monte sua equipe". **[call]** Os componentes (`TeamList`, `ProfessionalSheet`, `FeaturesPanel`) não mudam, só a página que os monta.
- `access.ts`/`canOpenPath`: atualizar listas (`HIDDEN_FOR_ADMIN` troca `/ajustes/recursos` por `/recursos`; profissional não abre `/gestao`, `/equipe`, `/recursos`; dona e gerente não precisam de `/meus-numeros`).
- Ajustes (`settings/summary.tsx`): grupos **Conexões** (WhatsApp, Calendários, Notificações), **Regras do atendimento** (Mensagens, Expediente, Pagamentos), **Ajuda** (Suporte). Equipe e Recursos saem. Tour de Ajustes: tirar os passos dessas linhas.
- Passo a passo "Monte sua equipe" e o card no Painel: trocar destinos para as rotas novas.
- **Equipe sem R$ repetido** **[call]**: a tabela/lista de `/equipe` deixa de mostrar as colunas Recebido e "Este mês" (agora na Gestão); fica Pessoa, Papel, Vínculo, Como recebe. A folha da profissional mantém o vínculo e a comissão (configuração). Evita o mesmo número em dois lugares.

## 7. 2A — Página Gestão (dona e gerente)

### 7.1 Conteúdo (celular, de cima para baixo)
1. Cabeçalho "Gestão" + botão **Exportar** (só dona).
2. Chips de período: **Este período** (o período de fechamento atual, ver §9.1; enquanto o 2B não existe = mês) · **Anterior** · **Escolher…** (folha com intervalo de datas). **[call]**
3. Cartão principal (vidro):
   - Dona: **"A pagar à equipe em <período>"** em roxo grande (soma do que a dona paga; aluguel a receber não entra nesse número) + 3 mini números: ocupação %, atendimentos, faltas %. **[decidido]**
   - Gerente: **"Ocupação do salão"** grande + atendimentos, faltas %, clientes novos. Nenhum R$.
4. **Por profissional** (link "Equipe ›"): uma linha por profissional ativa ou com atendimento no período: avatar com a cor dela, nome, selo do vínculo quando aluguel, "N atend. · X% ocupada", barra de ocupação; à direita (só dona) "R$ … a pagar" ou, no aluguel, "R$ … a receber" em verde. A dona aparece como "Você" sem acerto.
5. **Dica** (uma só, só se houver): "Sobra horário <dias e turno>" com ação "Vagas ›". Some se nada sobra.

Tocar numa profissional abre **folha** (nunca página): recebido, parte dela, ticket, atendimentos, ocupação, faltas, top 3 serviços; botões "Ver atendimentos" (abre `/agendamentos` filtrado por ela e período) e "Vínculo e comissão" (abre a `ProfessionalSheet` existente). Gerente: folha sem R$ e sem "Vínculo e comissão".

Desktop/tablet: 4 KPIs em linha, tabela por profissional (Profissional, Atend., Ocupação, Recebido, Vínculo, Acerto) ao lado do mapa "Onde sobra horário" (dia x manhã/tarde/noite). Tablet 1024 empilha. Gerente: tabela sem Recebido/Vínculo/Acerto.

### 7.2 Cálculos (consulta agregada no Postgres, sem tabela de resumo) **[call]**
- **Comissão automática desligada** (`tenant_features.commission_enabled`, padrão false) **[call]**: significa "não acerto a equipe pelo Bubbly". A Gestão mostra ocupação, atendimentos e faltas, sem "a pagar" nem barra de fechamento; no lugar do número grande da dona entra a ocupação e uma linha "Ligue a comissão em Recursos para fechar o pagamento da equipe ›". Ligada: tudo do 2B aparece. Mesma regra em Meus números.
- **Recebido, parte da profissional, a pagar/a receber**: reaproveitar `team/commission.commissionsInRange(tx, [from,to), professionalId?)` e `team/terms` (`shareOf`, `rentDue`). Funcionária: a pagar = comissão % sobre o recebido (salário fixo **não** entra no "a pagar" do sistema, só aparece como informação no fechamento — ver §9.3). Parceira: a pagar = 100 − % do salão. Aluguel: a receber = `rentDue`.
- **Atendimentos**: concluídos no período por profissional.
- **Faltas %**: faltas / (concluídos + faltas). Mesma regra de `finance/insights.noShows`.
- **Ocupação**: minutos agendados (concluídos + confirmados + faltas) / minutos de expediente da profissional no período, descontando bloqueios. Expediente por dia vem de `working_hours` (por profissional) e bloqueios de `blocks` (da profissional ou do salão todo). Período futuro conta só até agora. **[call]** Função pura `occupancy(slots, appointments, blocks)` com testes; a consulta só traz os dados.
- **Onde sobra horário**: a mesma conta por dia da semana x turno (manhã < 12h, tarde 12–18h, noite ≥ 18h), salão todo; dica = as duas células de menor ocupação com expediente aberto, se < 50%.
- **Clientes novos** (gerente): primeiro atendimento concluído do cliente no salão dentro do período.
- Tudo em `features/management/` (novo módulo): `core.ts` (regras puras), `queries.ts` (consultas com `withTenant`), `actions.ts`/loader da página, `ui/`.
- Desempenho: índices existentes `(professional_id, starts_at)`; revisar com EXPLAIN em banco de teste com 12 meses de dados sintéticos (1 salão, 5 profissionais, ~3 mil atendimentos).

### 7.3 Segurança
- Loader recebe o papel de `requireTenant()`; `canSeeMoney(role)` decide se as colunas de dinheiro são calculadas. Para a gerente o servidor **não calcula nem envia** R$ (campos `null`), como no Painel.
- `/gestao` exige `team.manage` (dona e gerente). Profissional → redireciona para `/meus-numeros`.
- Teste por papel: dona vê R$; gerente recebe `null`; profissional é recusada.

## 8. 2A — Meus números (profissional)
- Aviso no topo: "🔒 Você vê só o seu. O caixa do salão fica com a dona."
- Chips: Este período · Anterior.
- Cartão: **"Sua parte em <período>"** em verde grande (vínculo funcionária/parceira) ou **"Seu aluguel em <período>"** (aluguel: o que ela deve ao salão, em âmbar) + variação sobre o anterior + atendimentos, ocupação, faltas.
- **Meus horários**: resumo do expediente dela + próxima folga/bloqueio; "Editar ›" abre `/ajustes/expediente` (que já grava na agenda dela).
- **Dica** (uma): retornos atrasados dela ("12 clientes seus estão na hora de voltar · Chamar ›", reaproveita `listDueReturns` passando `professionalId` no 6º parâmetro; o 5º é `scopeId`).
- **Fechamentos** (entra com o 2B): lista dos fechamentos dela com status e recibo.
- Se `tenant_features.commission_enabled` estiver desligado, o cartão mostra só atendimentos/ocupação (sem R$). **[call]**
- Servidor filtra por `ownAgendaId(me)`; nunca aceita `professionalId` do cliente.

## 9. 2B — Fechamento e pagamento da equipe

### 9.1 Período de fechamento **[decidido]**
Configurado pela **dona** (a gerente não mexe em dinheiro), por salão, em Recursos (linha "Fechamento da equipe"):
- **Semanal**: segunda a domingo.
- **A cada 2 semanas**: segunda a domingo da semana seguinte (14 dias). Âncora = a segunda-feira escolhida pela dona ao ligar (padrão: a segunda desta semana). **[call]**
- **Quinzenal**: dia 1 a 15 e dia 16 ao último dia do mês.
- **Mensal**: dia 1 ao último dia.
**Aluguel em fechamento mais curto que o período do aluguel** **[decidido 04/12]**: o aluguel **mensal** entra **inteiro no fechamento que contém o último dia do mês** (os outros fechamentos do mês não cobram aluguel). Por coerência **[call]**: aluguel **semanal** entra no fechamento que contém o domingo daquela semana; aluguel **por dia** = dias com atendimento concluído dentro do próprio fechamento. Condição de cobrança igual à de hoje (`rentDue`: só se ela teve atendimento concluído no mês/semana). Isso exige um cálculo novo `rentForClosing(terms, período, diasTrabalhados)` sobre o `rentDue`.

Padrão: mensal. Mudar a periodicidade vale a partir do próximo período ainda não fechado; períodos fechados não mudam. **[call]** Por salão, não por profissional, no v1. **[call]** Datas no fuso America/Sao_Paulo.

### 9.2 Forma de recebimento da profissional **[decidido]**
Na `ProfessionalSheet`, seção **"Como recebe"** (só a dona edita; a profissional vê e pode sugerir? **não no v1** **[call]**):
- **Pix** (tipo e chave), **Dinheiro**, **Transferência** (banco, agência, conta — texto livre curto), **Outro** (texto).
Guardado em `professionals.payout_method` + `payout_details` (texto). A chave Pix é dado pessoal: aparece só para a dona e para a própria profissional; sai no "Baixar meus dados" e é apagada ao excluir a profissional/conta (LGPD).

### 9.3 Fluxo do fechamento
1. Na Gestão, quando o período atual termina (ou antes, se a dona quiser), aparece no topo uma barra: **"Fechar <período>"** (ex.: "Fechar 1 a 15 dez"). Um toque abre a **folha do fechamento**.
2. A folha lista cada profissional com: atendimentos, recebido, parte dela (ou aluguel a receber), **ajustes** opcionais (vale, desconto, bônus; valor ± e motivo curto) e o **total do acerto**. Funcionária mostra o salário fixo como linha informativa (não somada) **[call]**. Tocar numa linha mostra os atendimentos que entraram.
3. **"Fechar período"** grava um retrato (snapshot) dos números: a partir daí o fechamento **não muda**, mesmo que um atendimento seja editado depois. Atendimento antigo alterado depois do fechamento entra como **ajuste automático no próximo período** com o motivo "Correção de <período>". **[call]** Mecanismo, sem trigger nem coluna nova em `appointments`: ao fechar um período, o sistema recalcula a parte de cada profissional dos períodos já fechados dos últimos 90 dias com a mesma função do fechamento e compara com o `share_cents`/`rent_cents` gravado; diferença ≠ 0 vira `payroll_adjustments` (`source = correction`, ligado ao fechamento de origem) e não é gerada duas vezes (único por fechamento de origem + profissional + fechamento de destino).
4. Cada linha do fechamento fica **"A pagar"** (ou **"A receber"** no aluguel). A dona toca **"Marcar como pago"** → folha: data (hoje), forma (pré-preenchida pela forma da profissional, pode trocar), **comprovante** opcional (foto ou print) e observação. Vira **"Pago"** com quem marcou e quando.
5. Desfazer pagamento: possível no mesmo dia, com motivo; depois disso só por ajuste no próximo período. **[call]**
6. Fechamento com todas as linhas pagas = **"Quitado"**.

### 9.4 Recibo e relatório para a profissional
- Ao fechar, cada profissional recebe:
  - **No app**: em Meus números > Fechamentos, o relatório do período (atendimentos por dia, serviços, recebido, parte dela, ajustes, total, status).
  - **Push**: "Seu fechamento de 1 a 15 dez está pronto: R$ 1.284".
  - **WhatsApp: fora do v1** **[call]**. `professionals` não tem telefone; criar o campo traz LGPD e tela nova. O aviso vai por push + app (o que o Fernando pediu: o sistema manda o relatório à profissional). Fica anotado para depois, com telefone opcional na folha da profissional.
- Ao marcar pago: push "Pagamento registrado: R$ 1.284 via Pix" e o **recibo** passa a existir.
- **Recibo** = página de impressão `/fechamentos/<id>/recibo/<professionalId>` (cabeçalho do salão, período, profissional, linhas, total, forma, data do pagamento, "Recebi" com espaço para assinatura). PDF pelo "Imprimir/Salvar como PDF" do aparelho. Sem dependência nova. **[call]**
- Profissional vê só os dela; dona vê todos; gerente não vê fechamentos (é dinheiro).

### 9.5 Comprovante (imagem)
- Avaliação pedida pelo Fernando: o sistema **já guarda imagem** (comprovante do sinal, #311: `bytea` no Postgres com RLS, 90 dias). Uma foto reduzida no aparelho para ~150 KB (JPEG/WebP, lado maior 1600 px) custa pouco: 5 profissionais x 2 fechamentos/mês ≈ 1,5 MB/mês por salão.
- **v1: mesma solução do #311** (tabela com `bytea`, RLS por salão, rota autenticada que serve a imagem conferindo papel) **[call]**, com limite de 2 MB por arquivo depois de reduzir e tipos jpeg/png/webp/heic→jpeg.
- **Retenção: 5 anos** (prazo de prescrição trabalhista/fiscal usual) **[call]**; sai ao excluir o salão. Job de limpeza **novo e separado** do #311 (`payroll-receipts-retention`, diário no worker), apaga só a imagem; a linha do pagamento fica.
- Quando o volume crescer (muitos salões), mover para o **bucket da Railway** (já usado pelo `scripts/backup.ts` com `@aws-sdk/client-s3`), guardando só a chave no banco. Fora do v1.

### 9.6 Dados (migrations 0100+, só aditivas) **[call]**
- `tenant_features`: `payroll_period` (`weekly` | `biweekly` | `semimonthly` | `monthly`, padrão `monthly`), `payroll_anchor` (date, para biweekly).
- `professionals`: `payout_method` (`pix` | `cash` | `transfer` | `other` | null), `payout_details` (text, ≤ 200).
- `payroll_closings`: `id`, `tenant_id`, `period_start`, `period_end` (date), `closed_at`, `closed_by`, `status` (`open` | `settled`). Único `(tenant_id, period_start)`. RLS + FORCE.
- `payroll_lines`: `id`, `tenant_id`, `closing_id`, `professional_id`, `bond`, snapshot (`appointments`, `received_cents`, `share_cents`, `rent_cents`, `salary_cents`, `adjust_cents`, `total_cents`, `direction` `pay`|`receive`, `detail` jsonb com atendimentos/serviços), `status` (`due` | `paid`), `paid_at`, `paid_by`, `paid_method`, `note`. RLS + FORCE.
- `payroll_adjustments`: `id`, `tenant_id`, `professional_id`, `closing_id` null (pendente até entrar num fechamento), `amount_cents` (±), `reason`, `source` (`manual` | `correction`), `created_by`, `created_at`.
- `payroll_receipts`: `id`, `tenant_id`, `line_id`, `mime`, `bytes` bytea, `size`, `created_at`. RLS + FORCE.
- Permissões novas em `team/permissions.ts`: `payroll.manage` (só dona) e `payroll.own` (profissional lê os próprios fechamentos).

### 9.7 Erros e estados
- Loading/erro/sucesso visíveis (toast Sonner no topo para cada ação: fechar, marcar pago, desfazer, salvar forma).
- Fechar período sem nenhum atendimento: permitido, linhas zeradas omitidas; se ninguém tiver nada, "Nada para fechar neste período".
- Fechar o mesmo período duas vezes: recusado (`ALREADY_CLOSED`), índice único garante.
- Comprovante grande/inválido: mensagem clara, pagamento salvo sem comprovante se a dona quiser.
- Profissional desativada com linha a pagar: continua no fechamento até ser paga.

## 10. Testes
- Unit (Vitest): períodos (`periodOf(date, config)` para os 4 tipos, virada de mês/ano, ano bissexto, âncora biweekly), ocupação, dica de sobra, total do acerto (comissão, parceria, aluguel, ajustes ±), redução de imagem (tamanho/tipo).
- DB (Postgres `_test`): agregados por papel (dona R$, gerente null, profissional recusada), snapshot imutável, correção vira ajuste no próximo, índice único do fechamento, RLS das tabelas novas (outro salão não lê), retenção do comprovante.
- e2e (Playwright, PC do Fernando, iphone-15): menu da dona/gerente/profissional; redireciono de `/ajustes/equipe`; Gestão com números; Meus números; fechar período, marcar pago com comprovante, profissional vê o fechamento e o recibo.
- Atualizar fichas `docs/modulos/equipe.md`, `financeiro.md`, `perfil-ajustes.md`, `README.md` (novo módulo `gestao.md`).

## 11. O que fica com o implementador
- Nomes exatos de componentes, divisão de arquivos dentro de `features/management/` e `features/payroll/`.
- Ícones do menu (do conjunto atual `NAV_ICONS`), com fundo cheio de cor + ícone branco nos cartões.
- Texto fino dos toasts, mantendo termos neutros ("o cliente", "a profissional", "estabelecimento").
