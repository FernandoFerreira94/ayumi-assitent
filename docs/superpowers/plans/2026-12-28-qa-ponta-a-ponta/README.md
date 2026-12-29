# QA de ponta a ponta: plano de execução

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Marque os passos com `- [x]`.

**Goal:** provar o que funciona e o que não funciona nos três planos, com quatro contas falando entre si.
**Architecture:** `tests/qa/lab/` sobe serviços externos falsos; os roteiros em Playwright usam as telas reais e conferem o banco e as mensagens. Relatório fora do repositório.
**Tech Stack:** Next.js, worker pg-boss, Postgres 16, Playwright, Node HTTP.
**Spec:** [desenho](../../specs/2026-12-28-qa-ponta-a-ponta-design.md)

## Global Constraints
- Banco só local `_test`. Nenhuma chave ou telefone real. Nenhuma mudança em `src/`.
- Celular (iPhone 15) em tudo; computador (1440) nas telas principais.
- Um roteiro que falha não para os outros; anotar e seguir.

## Review Focus
1. Duas pessoas no mesmo horário ao mesmo tempo: só uma consegue.
2. A mesma mensagem ou o mesmo aviso de pagamento chega duas vezes: conta uma vez.
3. Uma conta tenta abrir dado de outra: recusado.
4. WhatsApp cai no meio do envio: a pessoa é avisada e o horário continua salvo.
5. A cliente responde fora do padrão ("pode ser", "ñ vou consegui", áudio): nada muda sem certeza.

## Task 1: Laboratório
**Files:** Create `tests/qa/lab/{externos.mjs,fetch-falso.cjs,subir.sh}`, `tests/qa/{base.ts,playwright.config.ts}`
**Produces:** `conta(nome)`, `mensagens(telefone)`, `escrever(de, para, texto)`, `pagar(id, estado)`, `foto(page, nome)`
- [ ] Central WhatsApp: `sendText` de A para o número de B chega no webhook de B com token válido
- [ ] Mercado Pago falso: criar Pix, consultar e avisar com assinatura válida
- [ ] App, worker e quatro contas no ar; teste de fumaça: agendar na conta A manda mensagem que aparece na conta B

## Task 2: Individual
| # | Roteiro | Tem de acontecer |
| --- | --- | --- |
| I1 | Cadastro por e-mail, primeiro acesso, tour | Chega ao Painel sem beco sem saída |
| I2 | Conectar WhatsApp e ver o código | Estado muda para conectado |
| I3 | Serviço, expediente, pausa, folga, feriado | Vagas batem com o expediente |
| I4 | Cliente: criar, buscar, telefone repetido, sem telefone, excluir | Sem duplicar; exclusão some da busca |
| I5 | Agendar, editar, remarcar, cancelar, falta, concluir | Status, mensagem e financeiro coerentes |
| I6 | Conflito, pausa e passado | Recusa ou aviso claro |
| I7 | 1º aviso e respostas 1, 2, 3, livre e SAIR | Confirma, remarca, cancela; SAIR silencia |
| I8 | Link público: código, marcar, remarcar, cancelar | Cai na agenda e avisa |
| I9 | Sinal: Pix pago, vencido, recusado, comprovante | Horário só confirma pago; vencido libera |
| I10 | Pacote, promoção, crédito e devolução | Saldo da carteira fecha |
| I11 | Produtos, venda com QR, despesas | Estoque e financeiro fecham |
| I12 | Horário fixo e lista de espera | Marca e oferece a vaga |
| I13 | Teste grátis, assinar, recusado, cancelar, voltar | Estados e textos certos, sem cobrança dupla |

## Task 3: Empresa
| # | Roteiro | Tem de acontecer |
| --- | --- | --- |
| E1 | Convite de cada papel, vencido e usado | Entra só quem deve |
| E2 | Cada papel tenta cada tela e cada ação | Igual à tabela de papéis da ficha |
| E3 | Mesmo horário com pessoas diferentes e iguais | Diferentes passam, iguais recusam |
| E4 | CLT, parceria e aluguel com atendimentos pagos | Conta igual à feita à mão |
| E5 | Fechar período, ajustar, pagar, desfazer, recibo | Valores não mudam depois |
| E6 | Link público escolhendo o profissional | Cai na agenda certa |
| E7 | Desativar quem tem agenda; limite de vagas do plano | Pede destino; explica o limite |
| E8 | Assinar cada faixa, subir e descer | Preço certo, equipe maior é barrada |

## Task 4: Agenda automática
| # | Roteiro | Tem de acontecer |
| --- | --- | --- |
| A1 | Liberar no admin, ligar, testar no app | Só a conta liberada vê |
| A2 | Marcar, remarcar e cancelar com "sim" | Só grava depois do "sim" |
| A3 | "não", mudança de ideia e horário ocupado entre proposta e "sim" | Não grava o errado |
| A4 | Assumir e devolver a conversa | IA fica calada enquanto a pessoa atende |
| A5 | Não cliente, limites e chave geral desligada | Cala e avisa |
| A6 | IA real: última bateria do GitHub | Listar o que falhou |

## Task 5: UX em todas as telas
- [ ] Foto de cada tela, vazia e com dados, celular e computador
- [ ] Medir: rolagem lateral, alvo menor que 44 px, campo menor que 16 px, texto cortado, botão coberto, erro no console
- [ ] Avaliar: ação principal ao alcance do polegar, quantos toques até cada tarefa, nome igual para a mesma ação, retorno depois de tocar

## Task 6: Segundo plano
- [ ] Repetir cada achado; descartar o que for do laboratório ou já resolvido em PR aberto
- [ ] Relatório com provas em `/mnt/project-files/qa/`
- [ ] Plano de correções por ondas, cada item com recomendação, para o Fernando escolher

## Task 7: WhatsApp real (só com o sim)
- [ ] Duas contas de teste novas em produção, uma por número autorizado
- [ ] Agendar, avisar, responder, remarcar, cancelar; conferir entrega e tiques
- [ ] Apagar as contas ao fim, com o ok
