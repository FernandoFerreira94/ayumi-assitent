# Suporte respondido dentro do sistema · desenho

26/12/2026. Aprovado pelo Fernando (prancha `Projetos/bubbly/prancha-suporte-no-sistema.html`, opção 1). Muda o que está em `2026-12-23-suporte-chamados-design.md`; o resto daquele desenho continua valendo.

## Regra central
O chamado de quem tem acesso ao sistema é respondido só no sistema. O WhatsApp avisa, com o link do chamado, e responde consultas ("como está meu chamado?"). Quem não tem como entrar continua sendo atendido pelo WhatsApp, como hoje.

**Quem tem acesso** (coluna `support_tickets.in_app`):
- abriu pelo app; ou
- abriu pelo WhatsApp num salão, e o telefone é de um login do salão (ou do cadastro de profissional dele), é o telefone comercial do salão, ou é um contato que confirmou por código o e-mail da dona.

Profissional cadastrada sem login não tem acesso. Salão com a conta encerrada (`tenants.closed_at`) também não: vale o WhatsApp enquanto estiver assim.

## O que muda
1. **Abertura.** A Bubbly diz que a resposta chega dentro do sistema e manda o link.
2. **Avisos no WhatsApp.** Nunca levam o texto da equipe nem o título de chamado aberto pelo app: só número, o que aconteceu e o link.
3. **Resposta escrita no WhatsApp.** Não é gravada e não avisa a equipe. A pessoa recebe: "Por aqui é só consulta 💜 Para a equipe receber, responda no chamado:" e o link. Vale também para "deu certo", para reabrir e para acrescentar algo.
4. **Alerta no Painel.** "A equipe espera sua resposta", com o título e o botão "Responder", no topo até a pessoa responder (ler não basta). Aparece para quem abriu; sem autor conhecido, para a dona.
5. **Lembrete.** Sem resposta em 24 h, um aviso a mais no celular e no WhatsApp, entre 9h e 20h. Um só por pergunta. O encerramento automático em 7 dias continua.
6. **Concluir com nota.** No Admin, "Concluir chamado" é um passo separado, com a nota obrigatória. A pessoa vê "Chamado concluído" com a nota em destaque e, por 7 dias, "Ainda preciso de ajuda". "Resolvido" passa a se chamar "Concluído" nas telas.
7. **Admin.** "Abrir no WhatsApp" aparece só para quem não tem acesso ao sistema.

## Dois defeitos que entram junto
- Quem abre pelo app não recebia aviso no WhatsApp: o código só lia `memberships.phone_e164`, que nada preenche. Passa a usar também o telefone do cadastro da profissional e, para a dona, o comercial.
- A profissional que abre pelo WhatsApp não via o próprio chamado: `opened_by` passa a ser achado também pelo telefone do cadastro dela.

## Segurança
- O telefone comercial pode ser o da recepção. Ele serve para avisar e para decidir `in_app`, mas **nunca** preenche `opened_by`: é por `opened_by` que `isProvenOwner` libera o link de senha.
- O telefone do cadastro só vira `opened_by` de login que não é `owner`, pelo mesmo motivo.
- Pelo WhatsApp, o título de chamado aberto pelo app não é mostrado.
- Push continua só com número e situação.

## Limite aceito
Quem toca no link sem estar logado passa pelo login e cai no Painel, onde o alerta do item 4 leva ao chamado. O endereço não é guardado durante o login.
