# Empresa: Vagas por profissional + papel Recepção (desenho)

Data: 13/12/2026 · Base: branch `claude/empresa` · Prancha aprovada: `Projetos\bubbly-auditoria\prancha-vagas-recepcao.html` (cópia nesta pasta).

## Por quê
No Empresa a página Vagas mostra horários errados (agenda única) e é pesada (botões grandes, cards que se empurram). O salão precisa de alguém no balcão que agende para todas e receba, sem ver o dinheiro do salão.

## Objetivos
1. Vagas calculadas por profissional (expediente, pausa, atendimentos e bloqueios de cada uma). Visão **Geral** = horário com ao menos uma livre (mostra quem, por pontinhos); visão **por profissional** = só ela.
2. Visual leve: celular com faixa de 7 dias + um dia por vez (Manhã/Tarde/Noite); desktop com 7 colunas da mesma largura; "Lista personalizada" e "Divulgar" como botões pequenos; Lista de espera como pílula.
3. Tocar num horário com 2+ livres abre folha "Quem atende?" (pré-marca quem tem menos atendimentos no dia); com 1 livre vai direto ao agendar com ela.
4. Papel **Recepção** (cor teal #0f8b8d): agenda/remarca/cancela para qualquer uma, cadastra clientes, registra pagamento do atendimento; vê só o próprio caixa do dia ("Meu caixa"). Sem Financeiro, Gestão, Equipe, Planos, Pagamentos, Recursos, Ajustes do salão, valores do salão.
5. "Também atende clientes": recepção (e gerente) pode ter profissional ligada (agenda própria, aparece nas vagas).

## Não objetivos
- Serviços por profissional (thread própria, migration 0137): até lá toda ativa conta para todo serviço.
- Venda de produto avulsa no balcão: usa o fluxo de produtos que existir na branch; se não houver venda avulsa, "Vender" fica fora deste plano (thread de Produtos).
- Segundo revisor (ordem do usuário): quem executa roda tsc/lint/testes.

## Anti-objetivos
- Individual (1 profissional) não pode mudar de comportamento: mesmas vagas de hoje, só o visual novo sem filtro.
- Recepção nunca pode ver números do salão nem editar vínculo/comissão.

## Abordagens consideradas
- **A (escolhida)** papel novo `reception` + profissional opcional ligada (mesmo modelo de dona/gerente com `professionalId`). Simples, reaproveita `can`/`canOpenPath`.
- B: "recepção" como flag de profissional: mistura agenda com permissão, quebra "profissional vê só o seu".
- C: gerente com permissões cortadas: confunde os dois papéis e o convite.

## Decisões
- Migration **0139** (reservada): CHECK de `memberships.role` e `team_invites.role` aceitam `reception`; `appointments.paid_by text` (user id de quem registrou o pagamento). Só roda com liberação do usuário.
- Filtro de Vagas usa o mesmo cookie `agenda_p` de Painel/Calendário.
- Profissional logada: só as próprias vagas, sem filtro (hoje ela nem abre Vagas; passa a abrir só as dela).
- "Meu caixa": soma de `appointments` com `paid_by = userId` e `paid_at` hoje, por forma (Pix/dinheiro/cartão).
- Lista de espera vem da main (junção main→claude/empresa). Pré-requisito do plano.

## Fica para quem executa
Nomes de componentes internos, animações (as já usadas), textos de erro no padrão do app.
