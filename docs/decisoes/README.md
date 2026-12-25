# Registro de decisões do Bubbly

Arquivo vivo. Uma linha por decisão, com link para onde está o detalhe. Não repete o plano: só aponta.
Ao decidir algo novo, acrescente a linha no tema certo (mais nova em cima) e atualize o status.
Comparação dos planos: [individual-x-empresa.md](individual-x-empresa.md).

**Status:** ✅ no ar (main/produção) · 🧪 pronto só na branch `claude/empresa` · 🛠️ em execução · 📝 desenhado/aprovado, sem código · ⏳ falta decidir

Onde moram os planos: `docs/superpowers/` (repo), pasta do projeto `/mnt/project-files/` (PF), PC `Desktop\WebCode\Projetos\` (PC), memória do projeto (MEM).

## Processo e regras de trabalho

| Decisão | Data | Motivo | Status | Onde |
|---|---|---|---|---|
| Opus faz plano e prancha; Sonnet implementa; outro Sonnet revisa | 04/12 | Gastar menos Opus sem perder revisão | ✅ regra | MEM `fluxo-modelos-execucao.md` |
| Todo plano com Superpowers (brainstorming → writing-plans) | 04/12 | Mesmo processo em todo plano, menos retrabalho | ✅ regra | MEM `regra-superpowers-planos.md` |
| Visual leve: só o relevante, componentes flutuantes, uma tela sem poluir | 04/12 | Sistema crescendo; não confundir | 📝 PR [#328](https://github.com/FernandoFerreira94/ayumi-assitent/pull/328) (aberto) | MEM `regra-visual-leve.md` |
| UI nova só com prancha HTML local aprovada (nunca artifact) | 02/12 | Validar antes de codar | ✅ regra | MEM `feedback-prancha-html.md` |
| Threads rodam no PC do usuário, nuvem só se pedir | 24/11 | Preferência do usuário | ✅ regra | MEM `device-git-github.md` |
| Nada do Empresa vai para main antes de validar tudo local | 02/12 | Há usuários reais | ✅ regra | MEM `salao-empresa.md` |

## Planos e comercial

| Decisão | Data | Motivo | Status | Onde |
|---|---|---|---|---|
| Dois planos: **Individual** (1 pessoa) e **Empresa** (equipe) | 02/12 | Público diferente, preço diferente | 📝 | [individual-x-empresa.md](individual-x-empresa.md) |
| WhatsApp oficial no Empresa: provedor escolhido **por salão** (`whatsapp_provider`), Meta Cloud API via Embedded Signup, avisos fora das 24h como modelos | 08/12 | Separar provedor do plano; Individual migra depois só trocando a coluna | 📝 D2–D4 aprovadas (modelo fora das 24h, aniversário desligado, coexistência); D1 revista: Bubbly paga a Meta via multi-parceiro com a Gupshup | [whatsapp-oficial-empresa.md](whatsapp-oficial-empresa.md) |
| WhatsApp: Empresa = API oficial; Individual = Evolution com limites | 04/12 | Escala e estabilidade no Empresa; custo baixo no Individual | 📝 | PF `cobranca-planos-marketing/pesquisa-2026-12-04.md` |
| API oficial cobra por mensagem desde 01/10/2026 (~R$ 0,035 utility/serviço, marketing ~R$ 0,32); franquia por profissional 400/mês (máx. 4 automáticas por atendimento, manual 30/dia) | 04/12 | Custo previsível no preço do Empresa | 📝 entra com os preços aprovados | MEM `dashboard-dono.md`, `cobranca-planos-marketing.md` |
| Uso grátis no lançamento; cobrança depois, avisando todos | 01/12 | Ganhar base primeiro | ✅ | MEM (índice) |
| **Preços para começar**: Individual R$ 39,90; Agenda automática +R$ 39,90 (Individual) e +R$ 79,90 (Empresa); Empresa por faixas 2–3 R$ 99,90, 4–6 R$ 149,90, 7–10 R$ 229,90, +R$ 24,90 por profissional acima de 10; franquia 400 msgs/prof, extra R$ 0,05; anual = 2 meses grátis | 04/12 | Aprovado pelo usuário "para de início"; custos são estimativa, medir com 5–10 clientes | 📝 revisar após medir; cobrança não começou | [proposta-planos-precos.md](proposta-planos-precos.md) |
| Cobrança do assinante: Mercado Pago Assinaturas, **opção A** (página de assinatura do próprio MP; o Bubbly nunca vê o cartão). Substitui a linha híbrida abaixo | 07/12 | Rápida, segura (SAQ A), sem IAP no app | 🛠️ tabelas, webhook, worker, ações, tela Plano e admin prontos no código; **desligada**; falta sandbox do MP e e2e com a chave ligada | [assinatura.md](../modulos/assinatura.md) |
| Aplicação do MP **separada** ("Bubbly Assinaturas", conta da WEB CODE) da aplicação OAuth do sinal; webhook e segredos próprios (`MP_BILLING_*`) | 04/12 | Não misturar avisos das contas dos estabelecimentos | 🛠️ | idem |
| **Sem bloqueio de acesso por plano**: direitos por plano existem como regra pura. O único limite é o das mensagens do WhatsApp pago pela Bubbly (saldo único, 23/12); Evolution e Meta não têm limite | 04/12, 07/12 | Uso grátis no lançamento; nunca operar no prejuízo quando ligar | ✅ regra pura (`entitlements.ts`) | idem |
| Cortesia por variável `BILLING_COURTESY_EMAILS` (nada de e-mail no repositório público; nunca entra no pós-cancelamento); cortesia por período, inclusive concedida pelo admin com motivo e registro em `admin_audit_log` | 04/12, 07/12 | Contas do dono liberadas; repo público | ✅ por e-mail; ✅ por período no código | idem |
| Cancelar não corta na hora: usa até o fim do período pago; **90 dias de "só consulta" contam do fim do período** (ver agenda e clientes, exportar, apagar já ou reativar com tudo de volta); aviso por e-mail só ao dono 7 dias antes da limpeza; **nada é enviado aos clientes finais**; depois dos 90 dias apaga os dados de operação e guarda só o exigido por lei (`billing_*`, `memberships`), o login leva à "Conta encerrada" com "Começar de novo" (assinaturas canceladas viram `expired`) | 07/12 | Prancha aprovada em 07/12 | ✅ no código (fila `account-closure`, `purge.ts`, guarda `ACCOUNT_READ_ONLY`), atrás de `BILLING_ENABLED`; falta validar no sandbox do MP | [assinatura.md](../modulos/assinatura.md) |
| Cancelar em 3 etapas com motivo e opt-in de novidades; oferta de **14 dias de cortesia** nas etapas 1 e 2, uma por assinatura; cortesia por período (14 dias, 1, 2 ou 3 meses, origem `cancel_offer` ou `admin`) pausa a cobrança no MP e ela volta sozinha no fim | 07/12 | Reter sem desconto permanente; cobrança nunca antes do fim da cortesia | ✅ no código; ⏳ Step 0 no sandbox do MP (retomar `authorized` volta a cobrar?) | idem |
| Tabela nova com `tenant_id` é apagada na limpeza por padrão; só `KEEP_TABLES` (`purge.ts`) fica; action de escrita nova exige a guarda de "só consulta" (teste de varredura) | 07/12 | Não esquecer dado pessoal nem deixar escrever em conta só para consulta | ✅ regra | idem |
| Teste grátis de 7 dias (era 14; trocado em 17/12/2026, migration 0151): `tenants.trial_ends_at` (corte de lançamento 07/01/2027 23:59 SP; conta nova `max(cadastro + 7 dias, corte)`); ao fim sem assinatura vira só consulta de 90 dias; aviso ao dono (push + e-mail) 3 dias antes e no último dia; Empresa fora de venda no lançamento; "Começar de novo" não ganha teste novo | 10/12 | Todos testam antes de pagar; nada age com a chave desligada | 🛠️ no código na branch `claude/teste-14-dias`, atrás de `BILLING_ENABLED` | [assinatura.md](../modulos/assinatura.md) |
| Cobrança só liga com ok do Fernando: `BILLING_ENABLED` + checklist "Antes de ligar" | 04/12 | Há usuários reais, uso grátis | ✅ regra | idem |
| Cobrança do assinante híbrida (loja + Mercado Pago Assinaturas) | 04/12 | Lojas exigem IAP; site usa MP | ⏳ superada pela opção A acima | MEM `cobranca-planos-marketing.md` |
| "IA agenda sozinha" (Agenda automática) = adicional pago nos dois planos | 02/12 | Custo de IA só para quem usa | 📝 | PF `gestao-empresa/2026-12-02-salao-empresa-agendamento-online-design.md` (D4) |
| Fechar lacunas vs Minha Agenda em 4 ondas (onda 1: aniversário, meta do mês, taxa da maquininha, saldo do pacote, preço novo nos já agendados) | 04/12 | Não ficar atrás do concorrente mais barato | 📝 PR [#328](https://github.com/FernandoFerreira94/ayumi-assitent/pull/328) | PF `concorrencia/desenho-ondas-minha-agenda.md`, `plano-onda1.md` |

## Empresa (equipe)

| Decisão | Data | Motivo | Status | Onde |
|---|---|---|---|---|
| Papéis: Dono (tudo), Gerente (agenda toda, edita serviços, sem R$), Profissional (só o seu) | 02/12 | Acesso limitado por função | 🧪 PR #312 | MEM `salao-empresa.md` |
| Comissão por vínculo: salário (CLT), parceria (Lei 13.352), aluguel; sem split | 02/12 | Cobrir os 3 formatos legais | 🧪 PR #312 | idem |
| Calendário do salão: Google/iPhone do dono recebe todos os atendimentos | 03/12 | Dono acompanha a equipe | 🧪 PR #312 | idem |
| Main juntada em `claude/empresa` (Mercado Pago, comprovante, termos) | 04/12 | Integração atualizada antes do seg.2 | 🧪 PR [#319](https://github.com/FernandoFerreira94/ayumi-assitent/pull/319) | PF `gestao-empresa/continuacao-empresa-2026-12-04.md` |
| Menu por intenção: Gestão, Equipe e Recursos saem de Ajustes; Planos vai para Conta; selo fixo "Admin" no que é só do dono | 04/12 | Ajustes = configurar uma vez; gestão no dia a dia | 📝 prancha v2 aprovada | PF `gestao-empresa/seg2/prancha-gestao-v2.html` |
| Gestão (só Empresa): número grande = a pagar à equipe; gerente vê sem R$; profissional vê "Meus números" | 04/12 | Individual não precisa de gestão de equipe | 📝 seg. 2A | idem |
| Fechamento e pagamento da equipe (Pix/dinheiro/transferência, marcar pago, comprovante opcional, recibo PDF, período fechado imutável) | 04/12 | Pedido do usuário | ⏳ seg. 2B; falta periodicidade | MEM `salao-empresa.md` |

## Pagamentos (sinal, restante, maquininha)

| Decisão | Data | Motivo | Status | Onde |
|---|---|---|---|---|
| Pacote vendido no agendar: sinal libera as sessões (opção A), padrão é pagar tudo, só "Já recebi" grava pago, desconto vale sobre o pacote, link só com Mercado Pago | 10/12 | Vender sem sair do agendar, sem marcar pago o que não caiu | 🛠️ em revisão | [pacote-no-agendar.md](pacote-no-agendar.md) |
| Sinal pelo Mercado Pago de cada estabelecimento (OAuth), link `/p/<token>` | 03/12 | Bubbly nunca toca no dinheiro | ✅ #310, #315 (falta pôr variáveis no Railway) | MEM `mercado-pago-sinal.md` |
| Página Pagamentos (extrato do mês, regras do sinal) | 03/12 | Ver o que entrou | ✅ [#320](https://github.com/FernandoFerreira94/ayumi-assitent/pull/320) | MEM `carteira-pacotes.md` |
| Guia passo a passo do MP em Pagamentos; MP já selecionado ao voltar | 04/12 | Conexão sem suporte | ✅ [#325](https://github.com/FernandoFerreira94/ayumi-assitent/pull/325), [#322](https://github.com/FernandoFerreira94/ayumi-assitent/pull/322) | MEM `mercado-pago-guia.md` |
| Botão "Enviar link do restante" | 04/12 | Cobrar o saldo sem maquininha | ✅ [#326](https://github.com/FernandoFerreira94/ayumi-assitent/pull/326) | MEM `link-restante.md` |
| Lembrete com sinal não pago vira "Sinal pendente" / "Cobrar sinal" | 03/12 | Não lembrar quem não garantiu o horário | ✅ [#323](https://github.com/FernandoFerreira94/ayumi-assitent/pull/323) | MEM `sinal-pendente-lembrete.md` |
| Maquininha = **Mercado Pago Point**; Stone e Cielo descartadas | 04/12 | Mesmo OAuth do sinal; API de Orders | 📝 | PF `produtos/2026-12-04-produtos-vendas-design.md` §5 |
| **Conta única** do atendimento (serviço + produtos), cobrada na Point ou por link; Bubbly divide serviço × produto | 04/12 | Abordagem A aprovada | 📝 | idem §6.2–6.3 |
| Juros do parcelado: padrão o cliente paga; dono/gerente pode mudar | 04/12 | Escolha do estabelecimento | 📝 | idem §6.9 |
| Crédito do cliente vem marcado na cobrança (pode desmarcar); várias formas na mesma conta | 04/12 | Crédito é direito do cliente | 📝 | idem §6.8–6.9 |
| Mãe e filha: duas contas juntadas por "+ Juntar com outra pessoa", um pagamento só | 04/12 | Prático, sem perder histórico de cada um | 📝 | idem §6.10 |
| Venda de balcão sem cliente ("Venda no balcão") | 04/12 | Não criar cliente fantasma | 📝 | idem §6.8, §6.10 |
| Várias Points com nome, uma cobrança por vez em cada; só dono/gerente gerencia | 04/12 | Controle e segurança | 📝 | idem §6.9 |
| Guia "Confira seus ajustes" logo após conectar o MP (taxas, juros, Points, chave Pix, recibo) | 04/12 | Nada fica mal configurado | 📝 | idem §6.9 |
| Taxa da maquininha repassada na comissão só para parceiro/aluguel; bloqueada para CLT | 04/12 | Leitura jurídica (TST); **confirmar com contador** | 📝 | idem §6.6 |
| Agendamento online v2: celular lembrado 180 dias (cookie httpOnly, só hash no banco, "Não é você?"), histórico só no aparelho confirmado, pagar sinal/total pelo link com o Mercado Pago do estabelecimento (reserva de 30 min) e fila de espera pelo link | 10/12 | Menos atrito para quem volta, sem login e sem expor dados; o convite pelo WhatsApp é de outra entrega (lista de espera) | 🛠️ | `docs/superpowers/arquivo/specs/2026-12-10-agendamento-online-v2-design.md`, `docs/modulos/agendamento-online.md` |

## Produtos

| Decisão | Data | Motivo | Status | Onde |
|---|---|---|---|---|
| Módulo Produtos: catálogo, estoque por movimentos, sugestões por tipo (barbearia/salão) | 04/12 | Mais gestão; Minha Agenda já tem produto | 📝 design aprovado; próximo: writing-plans | PF `produtos/2026-12-04-produtos-vendas-design.md` |
| Ordem: catálogo → conta manual → link → Point → comissão de produto (Empresa) | 04/12 | Entregar valor cedo | 📝 | idem §7 |
| Produtos em todos os planos x adicional; compra lança despesa; perguntar "vendeu produto?" ao concluir | 04/12 | — | ⏳ | MEM `produtos-vendas.md` |

## WhatsApp e mensagens

| Decisão | Data | Motivo | Status | Onde |
|---|---|---|---|---|
| Sistema só informa; menu 1/2/3 só nos avisos (o menu saiu em 24/12: a cliente responde em linguagem natural); Haiku lê só texto livre com lembrete aberto e comprovante | 03/12 | Previsível e barato | ✅ #308, #311 | MEM `regra-fim-do-1-2-3.md`, `comprovante-sinal-ia.md` |
| Enviar agendamento/confirmação pelo cartão | 03/12 | Envio manual quando precisa | ✅ [#321](https://github.com/FernandoFerreira94/ayumi-assitent/pull/321) | MEM `mensagens-manuais-cartao.md` |
| Tiques enviada/entregue/lida; aviso de envio/reenvio com spinner | 03–04/12 | Dono sabe se chegou | ✅ [#324](https://github.com/FernandoFerreira94/ayumi-assitent/pull/324), [#327](https://github.com/FernandoFerreira94/ayumi-assitent/pull/327) | MEM `mensagens-tiques.md`, `reenvio-mensagem-feedback.md` |
| Horário fixo nos planos: ao vender o pacote, Agendar depois, Agendar todas ou Horário fixo (robô mantém 4 semanas; pacote acabou, segue "a pagar") | 13/12 | Cliente fiel não precisa ser remarcado toda semana | 🛠️ branch `claude/project-thread-8hc4b9` | `docs/superpowers/arquivo/specs/2026-12-13-horario-fixo-design.md` |

## App (navegação) e admin

| Decisão | Data | Motivo | Status | Onde |
|---|---|---|---|---|
| Header mobile: avatar com selo ☰ + título centralizado; menu atual mantido (cards laterais descartados) | 04/12 | Mais leve | 📝 | MEM `header-mobile-sidebar.md`, PF `headers-mobile/` |
| "Próximos" no celular numa gaveta da direita (lingueta roxa), vale no Empresa (filtro por profissional) | 04/12 | Acesso por deslize, sem poluir o Painel | 📝 aguarda writing-plans | idem |
| Admin repaginado (opção B: Visão geral, Estabelecimentos com folha, Cobrança, Atendimento) | 04/12 | Ver só o relevante para precificar | 📝 prancha aprovada | PF `admin-repaginado/prancha-admin.html` |
| Contagem de mensagens: só as do sistema, sem falhas, por mês; eco do WhatsApp não rouba o tipo | 04/12 | "808 enviadas" estava inflado | 🛠️ PR [#329](https://github.com/FernandoFerreira94/ayumi-assitent/pull/329) (aberto) | MEM `dashboard-dono.md` |
