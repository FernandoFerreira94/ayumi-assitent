# Link do cliente: ações no horário e informação do salão

Aprovado pelo Fernando em 23/12/2026: opção A da prancha `Projetos/bubbly/prancha-link-acoes-cliente.html`, com as regras dela.

## Por quê
O cliente que abre `/s/<slug>` vê o próximo horário, mas não resolve nada ali e não sabe onde fica o salão nem quando atende. Tudo vira mensagem no WhatsApp.

## Objetivo
Com o celular lembrado, remarcar em até 4 toques e achar endereço, expediente e contato sem sair da página.

## Fora do escopo
Foto ou logo do salão, descrição de serviço, cancelar sozinho, escolher profissional, desfazer um pedido pelo link, ligar e desligar as ações em Ajustes.

## Caminhos considerados
- **A, ações à vista (escolhida):** um toque, nada escondido; página mais longa.
- **B, folha ao tocar no cartão:** página mais curta; o cliente pode não perceber.
- **C, abas:** cabe mais conteúdo; um toque a mais para agendar.

## Tela
1. Topo: iniciais, nome, "Atende hoje até 18:00" (ou "Hoje não atende").
2. "Olá, Bia" e "Não é você?". Cartão do horário: data, serviço, duração, valor e situação.
3. Ações: **Remarcar**, **Trocar serviço**, **WhatsApp**, **Como chegar**. Abaixo: "Não vai poder vir? Pedir cancelamento".
4. "Suas visitas" (como hoje).
5. Lista de serviços. Título "Agendar outro horário" se há próximo horário; senão "Escolha o serviço".
6. "Sobre o salão": endereço, dias e horários, Instagram, "Mudanças até 24 h antes".

Dado que o salão não preencheu some, sem espaço vazio. Ação indisponível some. Cada ação abre numa folha, nunca em outra página.

**Situação do horário:** Confirmado · Aguardando confirmação · Aguardando o ok do salão · Aguardando pagamento · "Você pediu ter, 29/12 às 10:30" · "Você pediu para cancelar".

## Regras
**Na hora** = o link não exige aprovação E faltam pelo menos `cancel_notice_hours` para o horário atual.

| Ação | Na hora | Senão |
|---|---|---|
| Remarcar | Move, mantém serviço, valor, duração e profissional; fica confirmado; avisa cliente (WhatsApp) e salão (push) | Pedido com dia e horário; o horário atual continua reservado |
| Trocar serviço | Troca no mesmo início se couber; avisa o salão (push) | WhatsApp com texto pronto |
| Pedir cancelamento | Nunca | Sempre pedido |
| WhatsApp | Abre `business_phone` com texto pronto | Some sem telefone |

- Trocar serviço vai para o WhatsApp também com sinal pedido ou pago, qualquer valor pago, pacote, mais de um serviço, desconto, valor adicional ou promoção.
- Serviços oferecidos na troca: visíveis no link, sem sinal, que a profissional do horário faz, com o preço e a duração do catálogo. Sem nenhum outro, a ação some.
- Esperando o ok do salão ou o pagamento: só WhatsApp e Como chegar.
- Com pedido em aberto, um novo pedido substitui o anterior e nunca vale na hora. Quem já pediu para cancelar não vê a ação de cancelar.
- O pedido do link aparece no mesmo alerta do pedido solto (PR 451), em Pendências e no cartão do horário.
- Aviso do sinal na folha de cancelar: só com valor pago, prazo já vencido e `late_cancel_keeps_deposit` ligado.
- Até 5 mudanças por hora por telefone e estabelecimento.

## Privacidade e segurança
- Muita profissional atende em casa: visita sem celular lembrado vê só bairro e cidade. Endereço completo e mapa só para cliente identificado.
- O navegador nunca recebe id de agendamento. Ele manda a data e a hora que a pessoa está vendo; o servidor acha o horário pelo cookie e recusa se mudou.
- As regras são sempre recalculadas no servidor.

## Decisões minhas, para conferir
- Fora do prazo, trocar serviço vai para o WhatsApp, e não vira pedido: o sistema não tem onde guardar "quer trocar de serviço".
- Endereço completo só para cliente identificado.
- Uma coluna nova em `appointments` (`link_request_at`), para o alerta saber que o pedido veio do link.
