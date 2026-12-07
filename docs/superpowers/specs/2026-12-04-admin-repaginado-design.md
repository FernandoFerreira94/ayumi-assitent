# Admin repaginado: uso por estabelecimento, custo do WhatsApp e navegação nova

Data: 04/12/2026. Thread "Melhorar gestão de usuários no admin". Prancha APROVADA pelo usuário: `/mnt/project-files/admin-repaginado/prancha-admin.html` (prints 1 a 6 na mesma pasta). Antecede: PR #329 (contagem só do sistema, por mês; spec `2026-12-04-admin-contagem-mensagens-design.md`).

## Por quê

O dono vai definir os preços dos planos. Decisão do usuário (04/12): **plano Empresa usa a API oficial do WhatsApp** (cobrada por mensagem enviada, R$0,035 utility/serviço no Brasil desde 01/10/2026, inclusive respostas na janela de 24h e respostas da IA); **Individual segue na Evolution** com regras e limites. O /admin precisa mostrar, por estabelecimento, quantas mensagens o sistema manda, para quê, quanto isso custaria na API oficial, quais funções são usadas e quanto de IA consome. Pedido explícito: "só o que é mais relevante, dar uma repaginada em tudo".

## Metas

1. Ver por estabelecimento e por mês: mensagens do sistema por **finalidade**, falhas, digitadas no celular (fora da conta), custo estimado na API oficial, funções usadas, uso de IA.
2. Visão geral com o que importa no mês e um cartão "Precisa de você" com alertas.
3. Menu menor: 9 itens viram 5 (Visão geral, Estabelecimentos, Cobrança, Atendimento, Segurança) em grupos.
4. Celular: sem abas no topo; **avatar com selo ☰** que abre menu lateral, com "Admin · área administrativa".
5. **Código do admin lembrado por aparelho por 30 dias** (decisão do usuário 04/12; hoje vale 7 dias por SESSÃO e volta a cada login).

## Não-metas

- Simulador de planos (preço e franquia editáveis) = opção C, depois.
- Cobrança real (Bloco 2) segue esperando; Cobrança mostra o estado vazio de hoje.
- Backfill da finalidade de mensagens antigas (ficam como "Outras").
- Trocar Evolution por API oficial.

## Anti-metas

- Nenhum dado de cliente final no admin (LGPD): só contagens e nome do estabelecimento/dona.
- Não criar páginas para ações: detalhe do estabelecimento é **folha** (vaul, padrão do `SubscriberSheet`).
- Não poluir (regra-visual-leve): cartão sem nada a dizer não aparece; alerta vazio some.

## Abordagens consideradas

- A. Só repaginar as 9 páginas: rápido, continua espalhado. Rejeitada.
- **B. Reorganizar em torno do estabelecimento (ESCOLHIDA pelo usuário)**: Visão geral, Estabelecimentos com folha, Cobrança (Assinantes + Pagamentos), Atendimento (Suporte, Avisos, Respostas, Feedback), Segurança.
- C. B + simulador. Fica para depois.

## Desenho

### Dados (backend)

1. **Finalidade da mensagem**: coluna `messages.purpose text null` (migration nova). Valores fechados (`MessagePurpose`): `booking` (agendamento/confirmação), `reminder` (1º e 2º aviso, nudge), `deposit` (pedido, cobrança, sinal pendente, sinal recebido, comprovante, link do restante), `reschedule`, `cancel`, `reply` (resposta automática ao 1/2/3 e "anotado"), `ai` (resposta escrita pela IA à cliente; hoje não existe, fica reservado), `manual` (envio pela tela do app). `phone` e `in` ficam null. Cada chamada de `recordMessage` de saída do sistema passa a informar `purpose`. Null em mensagem do sistema = "Outras".
2. **Uso de IA**: tabela `ai_usage(id, tenant_id null, feature text, model text, input_tokens int, output_tokens int, created_at)`; `feature` ∈ `reply_classify`, `date_pref`, `deposit_proof`, `owner_notice`. Gravado depois de cada `client.messages.create` com `res.usage`. Falha ao gravar só loga (nunca quebra o fluxo). Custo estimado: Haiku 5.5 US$0,10/MTok entrada e US$0,50/MTok saída (até 100K tokens por prompt; fonte platform.claude.com/docs/en/about-claude/pricing, 04/12/2026), câmbio fixo em constante.
3. **Aparelho confiável do admin**: tabela `admin_trusted_device(id, user_id, token_hash unique, created_at, last_used_at, expires_at)`. Ao confirmar o código no `/admin/verificar`, cria token aleatório, grava o hash e põe cookie httpOnly, Secure, SameSite=Lax, path `/admin`, 30 dias. `requireAdmin`: step-up da sessão válido OU cookie com token válido do MESMO usuário (então grava o step-up da sessão e renova `last_used_at`). "Desconectar outros aparelhos" (Segurança) também apaga os aparelhos confiáveis, menos o atual. Retenção apaga vencidos. Login por senha: `verifyTotp`/`verifyBackupCode` do `LoginForm` passam `trustDevice: true` (cookie do Better Auth, 30 dias padrão), para não pedir o código no login de novo nesse aparelho.
4. Constantes de custo num arquivo só (`features/admin/costs.ts`): `WHATSAPP_BRL_PER_MSG = 0.035`, `HAIKU_USD_PER_MTOK = { input: 0.1, output: 0.5 }`, `USD_BRL = 5.5` (ajustável), com data e fonte no comentário.
5. Consultas novas (como dono do banco, padrão de `usage.ts`):
   - `getTenantDetail(tenantId, month)`: mensagens do sistema por `purpose` (+ falhas, celular, recebidas), funções usadas (agendamentos criados, clientes ativos, despesas lançadas, sinais pagos no MP, pacotes vendidos, comprovantes lidos, pessoas na conta), IA (chamadas e tokens), conta (WhatsApp ligado, último uso, MP conectado, desde).
   - `getPlatformBreakdown(month)`: totais por `purpose`, funções mais usadas e IA de todos.
   - `getAttention()`: estabelecimentos sem WhatsApp (instância null) com agendamento no mês, parados há 7+ dias, suporte sem resposta (`unreadSupportCount`), respostas sem rótulo (`listUnclear`).
   - `month` = `?mes=YYYY-MM` validado por `month.ts`; padrão mês atual.

### Telas (prancha aprovada)

- **Casca** (`AdminShell`/`AdminNav`): desktop = menu lateral com 5 itens em grupos Negócio / Atendimento / Conta, selo "Admin · só você vê", "Voltar ao Painel" e Sair. Celular = cabeçalho com avatar (iniciais, selo ☰ e ponto vermelho quando há algo em Atendimento), título da tela, "Área administrativa" e selo "🛡 Admin"; o avatar abre menu lateral (folha da esquerda) com nome, "Admin · área administrativa", os 5 itens, badge do Atendimento, "Voltar ao meu Painel" e Sair. Itens com `aria-current`; foco preso na folha; Esc fecha.
- **Subabas**: Cobrança (Assinantes, Pagamentos) e Atendimento (Suporte, Avisos, Respostas, Feedback) mantêm as rotas atuais; o item do menu fica ativo em qualquer uma delas e cada página mostra a barra de subabas (chips, com contadores).
- **Visão geral** (`/admin`): 4 números (Estabelecimentos + ativos 7 dias; Agendamentos criados no mês + variação; Mensagens do sistema + média por agendamento; **Custo se fosse API oficial**), "Precisa de você" (some sem alertas), "Para que o sistema mandou" (barra empilhada por finalidade + "Fora da conta: N digitadas no celular"), Agendamentos em 12 meses (existente), Funções mais usadas no mês (inclui IA).
- **Estabelecimentos** (`/admin/estabelecimentos`; `/admin/uso` redireciona): busca sem acento, chips de ordem (Mais mensagens, Mais recentes, Parados), cartões com agendamentos, msgs do sistema, custo, selo do WhatsApp e "N pelo celular" em cinza. Toque abre a **folha** (`?id=<tenant>`, mês `?mes=`): custo do mês, mensagens por finalidade, falhas, celular (cinza, fora da conta), funções usadas (grade 2 colunas), IA (chamadas, custo), conta. Alternar "Este mês / Mês passado".
- Estados: carregando (skeleton), vazio honesto, erro com tentar de novo; números grandes na fonte da marca com cor por sentido (`HIGHLIGHT`). Fonte ≥ 16px nos campos.

## O que fica com quem executa

Nomes de componentes internos, skeletons, ordem exata dos chips, ícones (do conjunto `Icon` existente), textos de estado vazio (neutros, pt-BR).

## Riscos

- Numeração de migration: próxima livre era 0092 em 04/12; conferir `src/db/migrations` na hora (outras threads).
- `recordMessage` tem ~17 chamadas: esquecer uma vira "Outras"; teste confere que nenhuma chamada do sistema fica sem `purpose`.
- Cookie do aparelho só vale em `/admin`; logout apaga a sessão, mas o aparelho continua confiável (é o pedido). Celular roubado: "Desconectar outros aparelhos" limpa.
