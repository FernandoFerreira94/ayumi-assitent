# Plano de teste por conta no admin

**Pedido (10/12):** "adicionar opção de eu mudar o plano na página de admin para eu testar outras contas para ver o que tanto já fizemos".

**Por que não basta trocar o plano:** com `BILLING_ENABLED` desligado nenhuma tela de plano existe para ninguém, e o admin Assinantes fica vazio.

## Abordagens
1. **Modo de teste por conta (escolhida):** coluna `tenants.billing_test`; só a conta marcada vê as telas de plano, em produção, sem Mercado Pago. Custa uma migration.
2. Só no PC com `BILLING_ENABLED=true` (já existe `scripts/dev-billing-seed.mjs`): zero risco, mas não testa as contas reais nem usa o admin.
3. Ligar `BILLING_ENABLED` em produção: mostra tudo a todos. Descartada sem OK escrito.

## Regras
- Estados: `individual`, `empresa_2_3`, `empresa_4_6`, `empresa_7_10`, `read_only`, `closed`, `off`.
- Conta com assinatura real do Mercado Pago (`mp_preapproval_id`) é recusada. Nada dela é apagado.
- `off` apaga só as linhas de teste, zera o pós-cancelamento e desmarca a conta.
- Conta de teste nunca entra no job `account-closure` (nem aviso, nem limpeza) e não conta no admin Assinantes.
- Assinar, trocar de plano e anual continuam presos à chave global: na conta de teste respondem "A assinatura não está disponível agora". Cancelar, a oferta de 14 dias e "Começar de novo" funcionam.
- Toda mudança vai para `admin_audit_log`. "Só consulta" e "Encerrada" pedem confirmação, porque bloqueiam a conta.
- Empresa mostra só o plano: as telas de equipe seguem na branch `claude/empresa`.
