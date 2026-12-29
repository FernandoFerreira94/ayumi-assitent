# QA de ponta a ponta: Individual, Empresa e Agenda automática

**Por quê:** antes de vender, saber se cada plano funciona do cadastro ao cancelamento e se a pessoa acha os botões. Saída: um relatório e um segundo plano, para o Fernando decidir. **Nada do produto é corrigido nesta etapa.**

## Caminhos avaliados

| Caminho | Ganho | Custo |
| --- | --- | --- |
| **A. Laboratório isolado, depois prova curta no WhatsApp real (escolhido)** | App, worker e banco de verdade; dá para errar, repetir e pagar de mentira | Google, Apple e loja ficam de fora |
| B. Direto em produção | Tudo real | Dados de teste entre clientes, risco de mensagem errada, chip bloqueado por disparo |
| C. Só os testes automáticos | Barato | Eles já passam no CI; não mostram UX nem uma conta conversando com a outra |

## Laboratório

App compilado e worker rodando sobre o Postgres local `_test`. Só o que é externo é trocado, fora do código do produto:

- **Central de WhatsApp:** servidor HTTP que fala a API da Evolution. Mensagem de uma conta para o número de outra entra pelo webhook da outra, como no WhatsApp. Os telefones são fictícios.
- **Mercado Pago:** API falsa com os estados pendente, aprovado, recusado e assinatura; avisos assinados como os reais.
- **IA:** modelo roteirizado no laboratório (custo zero). A qualidade da IA real vem da bateria `eval-agenda.yml`.

## Contas

| Conta | Plano | Papel na simulação |
| --- | --- | --- |
| Studio Lia | Individual | manicure sozinha, cliente do Espaço Norte |
| Espaço Norte | Empresa | dona, gerente, CLT, parceria, aluguel e recepção |
| Studio Íris | Individual com Agenda automática | atendimento pela IA; recebe Lia como cliente |
| Barbearia Topo | Individual, barbearia | teste grátis, assinatura, troca de plano, cancelamento; cliente da Lia |

## Regras

- Telefone real nunca entra no repositório. Achado de segurança também não: vai só para a pasta do projeto.
- Produção (criar conta, mandar mensagem) só com o sim do Fernando, com contas de teste novas e sem disparo em massa.
- Cada achado tem: tela, passos, esperado, o que aconteceu, prova, gravidade (crítico, alto, médio, baixo) e proposta. Só entra o que foi repetido duas vezes.
- Regra documentada na ficha do módulo não é bug; se atrapalha, entra como melhoria.
