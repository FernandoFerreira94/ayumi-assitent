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

## Preços para começar (aprovados 04/12; revisar após medir custo real)
Cobrança ainda não começou; uso grátis. **Plano no ar, desligado (07/12):** tabelas, webhook e conferência do Mercado Pago prontos; ações e tela Plano em andamento; liga só com `BILLING_ENABLED` e ok do Fernando (ver [assinatura.md](../modulos/assinatura.md)). Valores finais em [precos-finais-2026-12-07.md](precos-finais-2026-12-07.md). Detalhe, custo e margem em [proposta-planos-precos.md](proposta-planos-precos.md).

| Plano | Mensal | Anual (2 meses grátis) |
|---|---|---|
| **Individual** | R$ 39,90 | R$ 399 |
| Individual + Agenda automática (IA) | R$ 79,80 (+R$ 39,90) | R$ 798 |
| **Empresa 2 a 3 profissionais** | R$ 99,90 | R$ 999 |
| **Empresa 4 a 6** | R$ 149,90 | R$ 1.499 |
| **Empresa 7 a 10** | R$ 229,90 | R$ 2.299 |
| Empresa 11+ | R$ 229,90 + R$ 24,90 por profissional acima de 10 | — |
| Agenda automática no Empresa | +R$ 79,90 por estabelecimento (200 conversas/mês) | — |

- Empresa inclui franquia de 400 mensagens por profissional/mês no WhatsApp oficial; acima disso R$ 0,05 por mensagem.
- Concorrência: Minha Agenda R$ 22,90–69,90, Trinks R$ 55–146 (WhatsApp à parte), Gendo R$ 49,98–178.
