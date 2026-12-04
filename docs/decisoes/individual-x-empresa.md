# Individual x Empresa

O que cada plano tem, para o comercial. Detalhe e origem de cada item em [README.md](README.md).
**Hoje (04/12) os dois planos estão grátis e sem trava de recurso.** O Empresa existe só na branch `claude/empresa` (não está em produção).

Legenda: ✅ no ar · 🧪 pronto na `claude/empresa` · 📝 decidido, sem código · 💡 **só proposta** (não decidido) · — não tem

## Em uma frase
- **Individual:** uma pessoa cuida da própria agenda, cobra sinal e resto pelo próprio Mercado Pago, e o Bubbly avisa os clientes pelo WhatsApp dela.
- **Empresa:** o dono gerencia uma equipe com acesso limitado, comissão e pagamento de cada profissional, com WhatsApp oficial do estabelecimento.

## O que só um tem

| Recurso | Individual | Empresa |
|---|---|---|
| Pessoas na conta | 1 | Dono + gerente + profissionais 🧪 |
| WhatsApp | Evolution (número próprio), com limites 📝 | API oficial do WhatsApp, franquia por profissional 📝 (franquia 400/mês 💡) |
| Papéis e acesso limitado (gerente sem R$, profissional só o seu) | — | 🧪 |
| Comissão por vínculo (CLT, parceria, aluguel) | — | 🧪 |
| Recursos (Ajustes > Recursos) | — | 🧪 |
| Calendário do salão (dono recebe todos no Google/iPhone) | — | 🧪 |
| Página Gestão (a pagar à equipe, por profissional, exportar) / "Meus números" do profissional | — | 📝 seg. 2A |
| Fechamento e pagamento da equipe (recibo, comprovante, período fechado) | — | 📝 seg. 2B (periodicidade ⏳) |
| IA de encaminhamento no WhatsApp | — | 📝 |
| Comissão de produto | — | 💡 |
| Repasse da taxa da maquininha na comissão (só parceiro/aluguel, nunca CLT) | — | 💡 |
| Quem cobra o quê (dono/gerente qualquer horário, profissional só os seus) | — | 📝 |
| Maquininha padrão por profissional | — | 💡 |
| Gaveta "Próximos" com filtro por profissional | — (versão simples) | 📝 |

## O que os dois têm

| Recurso | Status |
|---|---|
| Agenda, calendário, clientes, serviços, Financeiro, despesas | ✅ |
| Lembretes e avisos automáticos no WhatsApp; mensagens manuais pelo cartão; tiques de entregue/lida | ✅ |
| Sinal e link do restante pelo Mercado Pago do estabelecimento; página Pagamentos | ✅ |
| Comprovante de sinal lido pela IA (sem Mercado Pago) | ✅ |
| Crédito, pacotes e promoções do cliente | ✅ |
| Google Agenda e Calendário do iPhone | ✅ |
| Link público de agendamento com sinal online | 📝 (onda 2 / seg. 4) |
| Onda 1: aniversário, meta do mês, taxa da maquininha, saldo do pacote, preço novo | 📝 PR #328 |
| Produtos, estoque, conta do atendimento, link e maquininha Point | 💡 proposta "todos os planos" (⏳ todos x adicional) |
| Adicional pago "IA agenda sozinha" | 📝 |

## Preço e cobrança (ainda aberto)
- Individual: referência R$ 39,90 (R$ 49,90 citado) ⏳. Empresa: sem preço ⏳.
- Custo que o Empresa carrega: ~R$ 0,035 por mensagem na API oficial (≈ R$ 16/mês por estabelecimento com 150 atendimentos).
- Concorrência: Minha Agenda R$ 22,90 (Individual) a R$ 69,90 (equipe), sem sinal, sem Google Agenda, sem IA.
