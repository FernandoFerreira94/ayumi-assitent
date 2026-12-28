# Comandos do dono pelo WhatsApp · Desenho

Pedido do Fernando (28/12/2026): escrever para o número de suporte, do próprio celular, algo como "uma lead chamada Maria Júlia, telefone tal, acabei de sair do salão dela, dei 1 mês de teste, já manda as boas-vindas com o link", e a Bubbly reconhecer que é ele e fazer. **Aguarda aprovação.**

## Por quê
Registrar o combinado na saída da visita, sem abrir o Admin, e o cliente receber o link com a conversa ainda fresca.

## Como fica
> **Dono:** bubbly, uma lead chamada Maria Júlia do telefone 12 98888-7777, dei 1 mês para teste e já manda as boas-vindas
>
> **Bubbly:** Confere pra mim? 🫧
> Maria Júlia, (12) 98888-7777
> • Salvar o contato
> • 30 dias grátis, contados do cadastro
> • Mandar as boas-vindas com o link agora
> Posso fazer?
>
> **Dono:** sim
>
> **Bubbly:** Feito! Contato salvo, 30 dias reservados e boas-vindas enviadas.

Mensagem para a pessoa (texto fixo):
> Oi, Maria Júlia! Eu sou a Bubbly 🫧
>
> Você ganhou 30 dias grátis para testar a agenda e a gestão do seu negócio.
>
> Crie sua conta por aqui: https://app.bubbly.app.br/login
> No cadastro, informe este mesmo número de telefone e os dias entram sozinhos.
>
> Qualquer dúvida, é só me responder aqui 💜

Variações: sem dias, saem a frase dos dias e a do telefone. Quem já tem conta lê "Seu teste grátis agora vai até 07/02/2027. É só entrar por aqui: https://app.bubbly.app.br" no lugar das duas do meio.

## O que foi achado no código
- A pessoa do exemplo ainda não tem conta, e os dias grátis moram na conta (`tenants.trial_ends_at`). Os dias ficam **reservados** no contato e entram no primeiro acesso.
- O teste padrão já vai até 07/01/2027 para todos. O prazo só passa a valer com `BILLING_ENABLED` ligada; antes disso a data é gravada sem efeito visível.
- A cortesia do Admin é para quem já assina e só funciona com a cobrança ligada. Não serve para lead.
- `phoneKey` iguala um número brasileiro a um de outro país com os mesmos dígitos finais. Para reconhecer o dono é preciso exigir o 55.

## Regras
**Quatro ações, lista fechada:** salvar contato (nome, telefone e/ou e-mail, observação), liberar dias grátis (1 a 90), mandar boas-vindas, buscar um contato salvo. Outro comando de administração recebe a lista do que dá para fazer. Conversa comum segue para o suporte de sempre.

- **Confirmação:** só salvar ou buscar é feito na hora. Dias grátis ou mensagem a terceiro sempre pedem "sim", com nome, número e prazo escritos pelo código. Vale 15 minutos e uma vez só. "Sim, mas 15 dias" refaz a pergunta.
- **Dado faltando:** pergunta uma coisa por vez. Telefone incompleto nunca é completado por palpite; telefone e e-mail precisam estar escritos no que o dono mandou.
- **Dias, sem conta:** contados do cadastro, nunca menos que o teste padrão. Reserva nova substitui a anterior.
- **Dias, com conta em teste ou vencida:** somam ao fim do teste (ou a hoje, se venceu); a confirmação mostra a data final. A conta em "só consulta" por teste vencido volta ao normal.
- **Recusa com explicação:** conta com assinatura (atual ou cancelada), encerrada ou de teste interno. Nesses casos, Admin.
- **Encontrar no cadastro:** telefone do estabelecimento, telefone da dona ou e-mail confirmado igual ao do contato. Uma vez por contato.
- **Boas-vindas:** respeita quem pediu para não receber; repetir exige novo pedido e novo "sim". Dias liberados e mensagem que não saiu são informados separadamente.
- **Só texto:** áudio e cartão de contato ficam fora desta versão.

## Segurança
O repositório é público: o número é salvo em Admin > Suporte, nunca no código, em teste ou em documento.

| Risco | Trava |
|---|---|
| Celular ou chip do dono em mãos erradas | Lista fechada, "sim" obrigatório, aviso no push e ntfy a cada ação, 10 liberações e 20 mensagens por dia, botão de desligar no Admin |
| Alguém falsificar o número | O webhook já exige o segredo da instância; o número vem do WhatsApp, não do texto |
| Número salvo errado | Ao salvar, a Bubbly manda um aviso para ele: se não chegar, está errado |
| Texto encaminhado com ordem dentro | O modelo só preenche um formulário; quem grava é o código, depois do "sim" |
| Pessoa sair da administração | O número fica ligado ao usuário admin; fora de `ADMIN_USER_IDS`, para de valer |
| Mensagem repetida pela Evolution | Pedido com id único e troca de situação atômica |

Nada por aqui lê dado de cliente de salão, muda plano, cobra, cancela ou apaga. Todo pedido fica registrado com data e resultado. **Fator único:** o pior caso com o número comprometido são dias grátis e mensagens de texto fixo, dentro dos limites. Por isso o PIN fica como opção, não como padrão.

## Privacidade
Contato sem conta sai após 180 dias; pedidos, após 90. Conta apagada leva o contato junto. O Admin lista e exclui. Log e aviso sem nome, telefone ou e-mail.

## Abordagens
1. **O modelo preenche um formulário e o código faz (recomendada).** Uma chamada por mensagem, confirmação e execução previsíveis. Só faz o que está na lista.
2. **Dar ferramentas de escrita ao agente de suporte.** Menos código novo, mas mistura poder de dono com a conversa pública e deixa o modelo executar.
3. **Comandos rígidos ("/lead nome; telefone; 30").** Sem IA, mas perde o jeito natural que foi pedido.

Para ligar os dias à conta: **telefone ou e-mail (recomendada)** ou link pessoal. O link se perde quando a pessoa vai do navegador para a loja e instala o app.

## Decide o Fernando
Só o número e o "sim" (recomendado), ou também um PIN de 4 dígitos quando houver dias grátis. O PIN protege contra celular desbloqueado, mas fica escrito na conversa e pede um passo a mais.

## Fora
Áudio, cartão de contato, editar o texto pelo Admin, tirar dias já dados, mexer em assinatura.
