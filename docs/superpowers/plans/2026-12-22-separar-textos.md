# Separar os textos da Bubbly: desenho e plano

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:executing-plans. Execução em Sonnet, no PC do Fernando. Passos com `- [ ]`.
>
> **Situação:** aprovado e executado em 22/12. Juntar depende do OK do Fernando.

**Goal:** cada tarefa da Bubbly lê só o assunto dela, sem perder nenhuma regra.

**Architecture:** cada ficha grande vira uma página curta mais arquivos por assunto. Os trechos são movidos sem reescrever, e um script confere que toda linha antiga continua em algum lugar. Planos entregues vão para uma pasta de arquivo. Um teste no CI impede que os textos voltem a crescer.

**Tech Stack:** Markdown, Node, Vitest, `gh`, graphify.

**Spec:** a seção "Desenho" abaixo e `auditoria-bubbly.md` (mesma pasta).

## Desenho

**Por quê:** hoje uma tarefa na carteira lê cerca de 93 KB antes do código (`AGENTS.md`, mapa e ficha). A meta é cerca de 30 KB.

**Como fica o caminho de leitura**

```
AGENTS.md (até 8 KB) → mapa (até 14 KB) → carteira.md (até 10 KB) → só carteira/sinal.md
                    ↘ docs/regras-ui.md, só se a tarefa mexe em tela
```

**Caminhos considerados**

1. **Mover por assunto, sem reescrever (escolhido):** dá para provar por script que nada se perdeu. Alguns textos continuam longos.
2. Reescrever e resumir as fichas: ficaria menor, mas uma regra pode sumir sem ninguém notar.
3. Só cortar as fichas em pedaços por data: rápido, mas continua sendo um diário.

**Fora do escopo:** código do aplicativo, migrations, skills, imagens, `docs/decisoes`, `docs/videos`, e as fichas que não estão na Tarefa 3.

**Ajuste em relação à auditoria:** o limite da página curta passou de 8 para 10 KB. A agenda já soma 7,9 KB só com arquivos, dados e cuidados, e ainda precisa do índice.

## Global Constraints

- Branch `claude/separar-textos`, em worktree próprio criado de `origin/main`. Um PR rascunho, um commit por tarefa. Juntar só com OK do Fernando.
- Trecho movido fica com o texto igual. Só o título pode mudar, para tirar data, PR e número de tarefa. Migration citada no título vai para a primeira linha do trecho.
- Contradição entre dois trechos não se resolve sozinho: conferir no código. Se o código não responder, manter os dois e listar no PR.
- Os endereços `docs/modulos/<modulo>.md` não mudam: o código e outras fichas apontam para eles.
- Não editar arquivo em `src/db/migrations/`. A 0136 cita um plano que será movido; a citação antiga fica.
- Limites: `AGENTS.md` 8 KB; `docs/modulos/README.md` 14 KB; ficha dividida 10 KB; outro `.md` em `docs/modulos/` 20 KB. 1 KB = 1.024 bytes.
- Exceções do limite de 20 KB: `bolha.md` 28 KB e `assinatura.md` 25 KB. Elas só podem diminuir.

## Review Focus

1. Regra perdida na divisão: toda linha antiga existe em algum arquivo novo (Tarefa 1, usada nas Tarefas 2 e 3).
2. Link quebrado depois de mover, inclusive dos arquivos em subpasta: o teste falha (Tarefa 1).
3. Arquivo por assunto que ninguém acha: todo arquivo de `docs/modulos/<modulo>/` tem link na ficha (Tarefa 1).
4. Plano ainda em aberto arquivado por engano: só sai com PR juntado e sem pendência (Tarefa 4).
5. Ficha alterada na main durante o trabalho: a alteração entra no arquivo novo certo (Tarefa 5).

### Task 1: Conferência e trava

**Files:**
- Create: `tests/unit/docs-tamanho.test.ts`
- Create fora do repo: `conferir-divisao.mjs`, na pasta deste plano
- Create: `docs/superpowers/plans/2026-12-22-separar-textos.md` (cópia deste plano)

**Interfaces:** Produces `node conferir-divisao.mjs <repo> <arquivoAntigo> <arquivoNovo...>`. Lê o antigo com `git show origin/main:<arquivoAntigo>` e os novos no disco. Sai com 0 se tudo estiver lá; sai com 1 e lista as linhas que faltam.

- [ ] Rodar `gh pr list --state open --json number,files` e anotar os PRs que mexem nas 7 fichas ou no `AGENTS.md`. Em 22/12 eram #478, #143 e #353. Não mexer nesses PRs.
- [ ] Criar o worktree: `git worktree add ..\ayumi-separar-textos -b claude/separar-textos origin/main`.
- [ ] Escrever `conferir-divisao.mjs`. Comparar linha a linha, com contagem de repetidas, ignorando linhas vazias, títulos (`#`) e, em links, só o caminho dentro dos parênteses.
- [ ] Testar o script: `docs/modulos/carteira.md` contra ele mesmo sai com 0; contra uma cópia sem uma linha sai com 1 e mostra essa linha.
- [ ] Escrever o teste com estes casos:

```ts
it("AGENTS.md até 8 KB");
it("mapa de módulos até 14 KB");
it("ficha com subpasta até 10 KB");
it("demais fichas até 20 KB, com bolha 28 KB e assinatura 25 KB");
it("todo link relativo em AGENTS.md, docs/regras-ui.md e docs/modulos aponta para arquivo que existe");
it("todo arquivo em docs/modulos/<modulo>/ tem link em docs/modulos/<modulo>.md");
```

- [ ] A mensagem de erro de tamanho deve dizer o que fazer: `"<arquivo> tem X KB (limite Y KB). Mova um assunto para docs/modulos/<modulo>/."`
- [ ] Rodar `pnpm vitest run tests/unit/docs-tamanho.test.ts`. Esperado: falham os casos de tamanho. Se houver link já quebrado na main, corrigir aqui.
- [ ] Commit só do plano. O teste entra no commit da Tarefa 3, para nenhum commit ficar vermelho.

### Task 2: AGENTS.md, regras de tela e mapa

**Files:** Modify `AGENTS.md`, `CLAUDE.md`, `docs/modulos/README.md`. Create `docs/regras-ui.md`, `docs/modulos/_ligacoes.md`, `docs/modulos/_dividas.md`.

- [ ] Mover para `docs/regras-ui.md` estas regras permanentes: iPhone primeiro; nunca página para ação; Ajustes = lista + seções; ícones, toasts e Órbita; visual leve; teclado no iPhone; menu lateral e avatar.
- [ ] No lugar delas, em `AGENTS.md`: "**Vai mexer em tela, sheet, texto ou campo?** Leia `docs/regras-ui.md` inteiro antes de codar. É obrigatório."
- [ ] Trocar o número fixo da migration (0072, vencido) por: "próximo número: `git fetch` e `git ls-tree --name-only origin/main src/db/migrations/ | sort | tail -1`, mais 1. Confira também os PRs abertos. Não reaproveite buracos."
- [ ] Caminho de leitura, passo 3: "a ficha é uma página curta; abra só o arquivo do assunto que ela indicar".
- [ ] Em "Depois", acrescentar: "Regra nova entra no arquivo do assunto, no lugar da antiga, sem criar seção com data ou número de PR. A história fica no git."
- [ ] Em "Skills e fluxo", acrescentar: "Plano novo: `docs/superpowers/plans/<data>-<tema>/`, com `README.md` curto e um `tarefa-N.md` por tarefa. Quem executa lê o README e a tarefa da vez."
- [ ] Em `CLAUDE.md`, repetir o novo caminho de leitura em uma linha.
- [ ] Do mapa, mover "Matriz de ligações", "Fluxos que cruzam módulos" e "Jobs do worker" para `_ligacoes.md`; "Fora da main" e "Dívidas e furos" para `_dividas.md`. O mapa fica com a tabela, "Por plano" e um link para cada um.
- [ ] Corrigir no mapa o que diz que equipe, fechamento e gestão só existem em `claude/empresa`: `features/team`, `features/payroll` e `features/management` já estão na main. Acertar também as linhas com coluna a mais. Os PRs #135, #136, #143 e #153 continuavam abertos em 22/12, então essa nota permanece.
- [ ] Rodar `conferir-divisao.mjs` para `AGENTS.md` e para o mapa. Esperado: só aparecem as linhas trocadas de propósito nesta tarefa. Colar essa lista na descrição do PR.
- [ ] Commit: `docs: separa regras de tela e ligações do caminho obrigatório`.

### Task 3: Dividir as 7 fichas

**Files:** Modify as 7 fichas, `docs/modulos/assinatura.md` e `tests/db/agenda-scenarios.test.ts` (só o comentário com o endereço). Create os arquivos abaixo.

Cada ficha fica com: finalidade; tabela "Vai mexer em… → abra…"; as seções da coluna "Fica na ficha"; e "Regras que não podem quebrar", com até 8 linhas tiradas do próprio texto, cada uma com link para o assunto.

**carteira** · fica: introdução, Arquivos, Próximas fases, Cuidados

| Arquivo em `carteira/` | Recebe |
|---|---|
| `cancelamento-credito.md` | PR 1 (base); PR 3: cancelar, faltar, crédito e devolver |
| `sinal.md` | PR 2: sinal e saldo; Sinal pedido à cliente; Sinal pelo Mercado Pago; Pagamento total no pedido de sinal; Link agendado; Pedir sinal depois de agendar |
| `pacotes.md` | PR 4: pacotes; Uso do pacote à vista; Saldo do pacote (manual e automático); Pacote com desconto e sinal + restante; Agendar vendendo o pacote; Pacote como serviço no agendar |
| `pacote-por-link.md` | Venda de pacote por link de pagamento |
| `promocoes.md` | Promoções; Desconto em % ou R$; Promoção de desconto no agendamento; Presente de aniversário e promoção |
| `pagina-planos.md` | Página Planos; Desativar, editar e excluir; Escopo por profissional |
| `recebimento.md` | Página Pagamentos; Taxa do cartão; Quem recebeu |
| `horario-fixo.md` | Horário fixo |
| `../assinatura/pos-cancelamento.md` | Cobrança do assinante: regras e transições (com link em `assinatura.md`) |

**agenda** · fica: introdução, Arquivos, Dados, Ligações, Fluxo de agendar, Cuidados

| Arquivo em `agenda/` | Recebe |
|---|---|
| `agendar.md` | Convite para a agenda da cliente; Agendar em 4 passos; Evento de fora virando agendamento; Presente de aniversário; Pacote à venda; Agendar pela lista de espera; Horário fixo |
| `cartao-e-status.md` | Retorno ao concluir; Conclusão automática; Editar pelo cartão; Aviso de remarcação; Remarcar pelo cartão; Concluir com produtos usados |
| `pagamento-e-sinal.md` | Lista com sinal; Pagamento da cliente; Pagamento no card do dia; Reserva aguardando pagamento; Link agendado no cartão; Regras de tempo e pagamento |
| `por-profissional.md` | Pendências por profissional; Agenda por profissional; Seletor; Ganhos da dona sem quem aluga; Colunas por profissional |
| `paineis.md` | Painel no tablet/desktop; Gaveta dos Próximos no celular |

**equipe** · fica: introdução, Tabela e papéis, Matriz de papéis, Cuidados, Próximas tasks

| Arquivo em `equipe/` | Recebe |
|---|---|
| `permissoes.md` | Gerente com acesso restrito; Permissões; Revisão da Empresa; Recepção |
| `por-profissional.md` | Clientes, Agenda, Calendários, e Avisos e push por profissional; Calendário do salão; Gaveta dos Próximos |
| `convite-e-acesso.md` | Equipe, convite e telas por papel; Passo a passo da equipe; Cadastro completo e primeiro acesso; Convite por código |
| `comissao-e-recebimento.md` | Vínculo e comissão; Período do fechamento e "Como recebe"; Fechamento e "Como recebe"; "Como trabalha"; Chave de ofertas no contrato |
| `recursos-e-telas.md` | Recursos do salão e plano; Folha da profissional; Recursos: tela; Equipe e Recursos fora de Ajustes; Lista com resumo e perfil; Tour de Recursos |
| `historico.md` | e2e do segmento 1; Textos neutros; Main atualizada na Empresa |

**whatsapp** · fica: introdução, Arquivos, Dados, Ligações, Regras de negócio, Cuidados

| Arquivo em `whatsapp/` | Recebe |
|---|---|
| `respostas-da-cliente.md` | Silêncio por padrão; Respostas não entendidas; Remarcar: dia de preferência; Resposta à oferta da lista de espera; Pedido solto; Pedido de cancelar marcado; Remarcar com opções |
| `envio.md` | Tiques; Evolution com correção do ack; Mensagens pelo cartão; Bot da Bubbly; Link de cadastro; Divulgação; Número da equipe |
| `oficial-meta.md` | Recebimento e administração por salão; Acesso encerrado pela Meta; Janela de 24h; Avisos por `sendNotice`; Webhook da Meta; Conexão, modelos e telas |

**clientes** · fica: introdução, Arquivos, Dados, Ligações, Cuidados, Exclusão (LGPD), Total de clientes

| Arquivo em `clientes/` | Recebe |
|---|---|
| `cadastro.md` | Seleção e exclusão em lote; Cliente sem telefone e Instagram; Link "complete seu cadastro" |
| `historico-e-retorno.md` | Retorno e histórico no cartão; Para chamar; Desktop; Histórico completo; Lista de espera na ficha |
| `aniversario.md` | Aniversário; Aniversário na tela; Presente de aniversário; Parabéns automático |
| `por-profissional.md` | Clientes da profissional; Quem atende e contatos da profissional |

**lembretes** · fica: introdução, Arquivos, Chave {profissional}, Dados, Ligações, Cuidados, Regras de tempo

| Arquivo em `lembretes/` | Recebe |
|---|---|
| `textos.md` | Aviso ao remarcar; Textos; Central de mensagens; Mensagens ao cliente no cartão |
| `sinal.md` | Comprovante do sinal lido pela IA; Sinal nas mensagens; Link agendado e rodada nova do worker; Varredor do link de pacote |
| `envio.md` | Confiabilidade e cancelamento; WhatsApp oficial |

**agendamento-online** · fica: introdução, Estado e Redeploy, Cuidados, Privacidade, Pendências conhecidas, Consentimento de WhatsApp

| Arquivo em `agendamento-online/` | Recebe |
|---|---|
| `pagina-publica.md` | Página pública v1; Lembrar o celular; Página do cliente v2 |
| `confirmar-e-aprovar.md` | Código pelo WhatsApp; Confirmar e entrar na lista; Espera meu ok |
| `ajustes.md` | Estado (endereço, ajustes e leitura pública); Colunas e ajustes da v2 |
| `pagar-adiantado.md` | Pagar adiantado pelo link |

Para cada ficha, na ordem acima:

- [ ] Mover as seções e escrever a página curta. Seção que apareceu na main depois de 22/12 e não está nas tabelas vai para o assunto mais próximo; anotar no PR.
- [ ] Onde um trecho novo substitui um antigo do mesmo arquivo, deixar o vigente primeiro e marcar o outro com "Antes:".
- [ ] Rodar `conferir-divisao.mjs` com a ficha antiga e todos os arquivos novos dela. Esperado: 0 linhas faltando. Na carteira, incluir `assinatura/pos-cancelamento.md`; em links, conferir o caminho novo.
- [ ] Commit: `docs(<modulo>): separa a ficha por assunto`.

Depois das 7:

- [ ] Apontar links de outras fichas para o assunto certo e trocar o endereço no comentário de `tests/db/agenda-scenarios.test.ts` para `docs/modulos/agenda/pagamento-e-sinal.md`.
- [ ] Como `assinatura` ganhou subpasta, o caso "ficha com subpasta até 10 KB" deve tratar `assinatura.md` como exceção de 25 KB.
- [ ] Rodar `pnpm vitest run tests/unit/docs-tamanho.test.ts`. Esperado: tudo passa. Commit do teste: `test: limita o tamanho das fichas e confere os links`.

### Task 4: Arquivar planos entregues

**Files:** Create `docs/superpowers/README.md` e `docs/superpowers/arquivo/{plans,specs}/`. Move planos e desenhos com `git mv`.

- [ ] Para cada par plano/desenho, achar o PR com `git log --format='%h %s' -- <arquivo>` e `gh pr list --state all --search "<tema>"`, e conferir com `gh pr view <n> --json state,mergedAt`.
- [ ] Arquivar só se o PR que **implementa** estiver `MERGED`, todas as etapas do plano tiverem PR juntado e nenhum PR aberto mexer no arquivo. PR que só adicionou o plano não vale. Na dúvida, fica.
- [ ] Desenho e plano do mesmo tema andam juntos, com os `assets` deles. `docs/superpowers/evidencias` não se move.
- [ ] Escrever `docs/superpowers/README.md`: tabela dos abertos (tema, o que falta, PR) e a frase "Entregues em `arquivo/`. Não leia para saber a regra atual: use a ficha do módulo."
- [ ] Corrigir links em `docs/` que apontavam para arquivo movido. Conferir com `git grep -n "superpowers/\(plans\|specs\)/" -- docs`; só migrations podem manter o endereço antigo.
- [ ] Commit: `docs: arquiva planos entregues e lista os abertos`.

### Task 5: Conferir e entregar

- [ ] `git fetch` e `git merge origin/main`. Se alguma ficha dividida mudou na main, levar a mudança para o arquivo do assunto e rodar `conferir-divisao.mjs` de novo.
- [ ] Rodar `pnpm typecheck && pnpm lint && pnpm test` com o banco local de teste, e `graphify update .`.
- [ ] Um revisor novo recebe três tarefas de exemplo ("mudar o texto do pedido de sinal", "novo papel na equipe", "cliente remarca pelo WhatsApp") e segue só o caminho de leitura. Anotar os KB lidos e se ele achou a regra certa. Se não achar, corrigir o índice da ficha.
- [ ] Conferir que `git diff --stat origin/main` só mostra `.md`, o teste novo e o comentário em `agenda-scenarios.test.ts`.
- [ ] Abrir o PR rascunho com: antes e depois em KB, linhas trocadas de propósito, contradições encontradas e PRs abertos que vão precisar de ajuste.
- [ ] Pedir ao Fernando o OK para juntar. O merge refaz o deploy sozinho, sem mudança no aplicativo.

## Execução

Recomendado: um Sonnet faz as tarefas em sequência e um revisor novo confere no fim. As tarefas mexem nos mesmos textos, então dividir entre vários criaria conflito, e o script já prova a maior parte.
