# Atendimento humano no número de suporte

**Pedido (22/12):** quando a pessoa quiser falar com gente, ou a conversa complicar, a Bubbly avisa o dono para ele assumir pelo WhatsApp. Enquanto o dono conversa, a IA fica calada. Aprovado na thread em 22/12.

## Hoje
- Pedir uma pessoa ou a IA passar a conversa: IA calada por 12 h (`bolha_contacts.human_until`) e push ao dono. **Mudou em 23/12:** só 30 min se ninguém da equipe escrever; as 12 h valem quando o dono entra na conversa.
- `handleBolha` ignora `fromMe`: se o dono escreve por conta própria, a IA continua respondendo junto.

## O que muda
1. **Dono escreveu, IA cala.** Mensagem do dono (texto ou mídia) pelo celular cala a IA naquela conversa por 12 h, e cada mensagem dele renova o prazo. O texto entra no histórico, para a IA ter contexto quando voltar.
2. **IA percebe que complicou.** Motivo novo `complicou`: pessoa irritada, repetindo a mesma dúvida, ou a orientação já não resolveu duas vezes.
3. **Aviso melhor.** Push e ntfy (prioridade alta) com o motivo. Sem telefone, nome ou texto: o tópico do ntfy é público. Link para `/admin/suporte`.
4. **Sem aviso repetido.** Se a última resposta da conversa foi do dono, mensagem nova da pessoa não gera aviso: ele já está na conversa.
5. **Liberar antes.** `/admin/suporte` lista as conversas em atendimento humano, com telefone, até quando a IA fica calada, "Abrir no WhatsApp" e "Devolver para a Bubbly".

## Abordagens para separar o dono do eco dos envios do sistema
O WhatsApp devolve `fromMe` também para o que a própria Bubbly envia. Confundir os dois calaria a IA depois de cada resposta.
- **Marca invisível (escolhida):** tudo que o sistema manda por esse número termina com U+2063. `fromMe` sem a marca é o dono. Não depende de banco nem da ordem de chegada. Perde: se a marca sumir no caminho, a IA se cala; por isso o teste real é obrigatório.
- Comparar o id do envio: o eco pode chegar antes de o id ser gravado.
- Comparar com o texto salvo: boas-vindas e links não são gravados na conversa.

## Fora do escopo
Responder pelo painel; aviso para mais pessoas; IA do WhatsApp dos salões.
