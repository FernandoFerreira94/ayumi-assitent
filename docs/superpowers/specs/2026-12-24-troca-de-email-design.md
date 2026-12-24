# Troca do e-mail da conta

**Pedido (23/12):** a cliente quer mudar o e-mail da Bubbly, porque não lembra, não usa mais ou perdeu o acesso, sem perder a agenda nem o calendário. Caminho A escolhido em 24/12: tela no app e recuperação com o ok do Fernando.

**Por quê:** hoje não existe troca. Quem perde o e-mail pode ficar fora da conta, com a agenda dentro.

## Objetivos
- Quem ainda entra troca sozinha, em Meu perfil.
- Quem perdeu o acesso volta para a mesma conta, com aprovação do Fernando.
- Agenda, clientes, histórico, plano e equipe continuam iguais. Trocar a conta Google não quebra os horários já marcados.

**Fora do escopo:** juntar duas contas; passar o estabelecimento para outra pessoa; trocar o e-mail do pagamento no Mercado Pago; a IA mudar o e-mail.

**Seria um fracasso se:** alguém com o celular da dona tomasse a conta; a cliente perdesse agenda ou acesso no meio da troca; um horário aparecesse duas vezes no mesmo calendário.

## Como é hoje
- Tudo fica preso ao login (`user.id`), não ao e-mail. Mudar `user.email` não mexe na agenda.
- O Google entra pelo identificador da conta Google, não pelo e-mail. Trocar só o e-mail não desliga o Google.
- O Better Auth tem `changeEmail`, desligado no projeto.
- `google_event_links` guarda o evento por login, sem dizer em qual conta Google ele está. Trocou de conta Google, o app manda atualizar um evento que não existe no calendário novo e recebe 404.
- O app nunca gravou o celular pessoal da dona: `memberships.phone_e164` existe, mas nenhum código preenche. O que há é o telefone do estabelecimento, que pode ser o da recepção.
- O link do `changeEmail` não pode ser cancelado depois de enviado.
- Conta de cortesia é reconhecida pelo e-mail (`BILLING_COURTESY_EMAILS`): trocar o e-mail tiraria a cortesia.

## Abordagens
- **A. Tela no app e recuperação com aprovação (escolhida).** Resolve os dois casos; dá mais trabalho.
- **B. Só a tela.** Mais rápida; quem perdeu o acesso segue sem saída.
- **C. A IA troca pelo WhatsApp.** Rápida; quem pegar o celular toma a conta.

## 1. No app: Meu perfil
Linha **E-mail de acesso**, com o e-mail atual e "Trocar", para todos os papéis.
1. Digita o e-mail novo e confirma que é ela: a senha ou, se só entra pelo Google, um código de 6 números enviado ao e-mail atual. Sem senha e sem o e-mail atual, o caminho é a recuperação (parte 2).
2. "Enviamos um link para o e-mail novo. O e-mail só muda depois que você tocar nele." O link vale 24 horas. Até lá, tudo continua no antigo. O e-mail atual recebe na hora um aviso com "Não fui eu", que cancela o pedido.
3. Tocou no link: o e-mail muda. O antigo recebe "O e-mail da sua conta mudou. Não foi você? Fale com a gente".

- Usa a mesma tabela de pedidos da parte 2, e não o `changeEmail`, para o pedido poder ser cancelado. Pedido novo cancela o anterior.
- E-mail que já tem conta: a tela responde igual, para não revelar quem é cliente, e nada muda.
- Continua entrando pelo Google de antes, e a tela diz isso.
- Conta de cortesia por e-mail e administrador da plataforma: a tela não troca e manda falar com o suporte.

## 2. Perdeu o acesso: chamado e aprovação
1. Ela chama a Bubbly no WhatsApp. A IA explica o caminho do app; se ela não consegue entrar, abre um chamado com o motivo novo `trocar_email` e pergunta o e-mail novo. A IA nunca diz qual é o e-mail atual nem promete a troca.
2. No Admin, a folha do chamado mostra o cartão **Trocar e-mail da conta**: e-mail atual, e-mail novo e de onde veio a mensagem: celular da dona, telefone do estabelecimento ou outro número.
3. **Prova (a confirmar com o Fernando).** Vale o celular da dona ou o telefone do estabelecimento, sempre com as duas proteções do passo 4. Outro número deixa o botão desligado, com "Este número não está na conta. Confirme por outro caminho.", e não há como forçar.
4. Ao abrir o pedido, o e-mail antigo e os aparelhos em que a conta está aberta recebem um aviso com "Não fui eu", que cancela. O botão Aprovar só libera **24 horas** depois do aviso.
5. O Fernando toca em **Aprovar**. O e-mail novo recebe um link de uso único, por 24 horas, que confirma o e-mail e abre a tela de criar senha.
6. Com a senha criada, numa transação só: muda o e-mail, grava a senha, derruba as sessões abertas e desliga a conta Google antiga. Antes disso nada muda, então um link perdido não deixa ninguém sem conta.
7. Ela entra, vê a agenda inteira e, se quiser, conecta o Google novo.

- Só para a dona. Profissional ou gerente que perdeu o e-mail recebe da dona um convite novo no e-mail novo; a agenda fica na profissional, não no login.
- E-mail novo que já tem conta: a aprovação é recusada, com o motivo na tela, e a cliente escolhe outro ou apaga a conta vazia que criou. A conferência se repete na hora de criar a senha.
- Vale um pedido por conta. Pedido novo cancela o anterior.
- **Celular para recuperar a conta:** campo novo em Meu perfil, confirmado por código no WhatsApp e só trocado com a senha. Preenche `memberships.phone_e164`, para a prova ficar mais forte com o tempo.
- Cada passo vai para a auditoria, sem os e-mails no log.
- O agente dos chamados trata `trocar_email` como assunto só da equipe.

## 3. Google Agenda na conta nova
- `google_event_links` passa a guardar em qual conta Google está cada evento.
- Evento em outra conta Google: o app cria um novo no calendário atual e guarda o novo. O antigo fica no calendário velho, que o app não alcança mais.
- Reconectou a **mesma** conta: atualiza os eventos que já existem, sem repetir.
- Ao conectar uma conta diferente, o worker recria aos poucos os horários futuros. Os passados não são recriados.
- Horários ocupados que vieram do Google antigo saem.
- Com duas contas Google no mesmo login, vale a ligada por último.

## Dados
Migration nova, no próximo número livre depois da do agente dos chamados.
- `email_change_requests`: login, origem (`app`, `support`), chamado, telefone de origem conferido, e-mail novo, situação (`requested`, `approved`, `done`, `cancelled`, `expired`), quem aprovou, hash do link, validade. Só o servidor lê; apagada 30 dias depois de terminar.
- `google_event_links.google_account_id`, preenchido com a conta ligada hoje. Vazio vale como a conta atual.
- `trocar_email` nos motivos de chamado.

## Entregas
1. Conserto do Google Agenda (parte 3). Vale sozinho: o problema já existe para quem troca de Google.
2. Tela no app (parte 1).
3. Recuperação pelo Admin (parte 2), com a IA e o guia atualizados. Depende do agente dos chamados.

## Como conferir
- Link vencido, usado ou de outro pedido não muda nada; aprovar duas vezes manda um link só.
- Número fora da conta não libera a aprovação; antes de 24 horas também não; "Não fui eu" cancela mesmo depois de aprovado.
- Depois da recuperação, a senha, as sessões e o Google antigos não entram mais.
- Agenda, clientes, plano e equipe iguais antes e depois.
- Trocar de Google: horário futuro aparece uma vez no calendário novo; reconectar a mesma conta não duplica.

## Decisões minhas, para conferir
A tela pede a senha ou um código no e-mail atual; a recuperação espera 24 horas; ela desliga o Google antigo; só a dona recupera pelo suporte; conta de cortesia troca só pelo suporte; a ordem das três entregas.
