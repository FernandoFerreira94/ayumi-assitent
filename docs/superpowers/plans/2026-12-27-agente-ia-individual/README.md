# Agenda automática no Individual · Plano

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, tarefa por tarefa. **Só começar com o ok do Fernando.**

**Goal:** a IA agenda, remarca e cancela pelo WhatsApp do Individual, com limites e controle da dona.
**Architecture:** o webhook guarda a mensagem e marca a conversa para dali a 8 s; o worker lê, chama o Haiku e valida. A IA só propõe; `agenda-ia/act.ts` grava usando o mesmo núcleo do link público.
**Tech Stack:** Next.js 16, Drizzle/Postgres com RLS, worker pg-boss, Anthropic SDK (`claude-haiku-5-5`), Evolution, Vitest, Playwright. Sem dependência nova.
**Spec:** `docs/superpowers/specs/2026-12-27-agente-ia-individual-design.md`

## Global Constraints
- Nada roda sem as quatro: chave geral, conta liberada, plano Individual e interruptor da dona. Erro ao ler qualquer uma = desligado.
- 150 conversas/mês, 24 h por conversa, 5 respostas da IA, espera de 8 s, 20 respostas/hora por conta, 30 leituras/dia por contato, proposta de 30 min, US$ 0,30/dia por conta, US$ 50/mês no total.
- Só o sistema grava e escreve confirmação. Texto do modelo nunca diz que algo foi marcado.
- Log sem telefone completo, texto de mensagem ou token. O modelo não recebe id nem telefone.
- **Liquid Glass é requisito do dono (27/12):** toda tela nova usa as peças da tabela abaixo (`docs/modulos/liquid-glass.md`). Não copiar o visual do HTML da prancha, não editar `components/liquid-glass/`, não criar peça de base. Vidro desligado ou sem placa de vídeo: a tela continua legível e funcionando.
- App do iPhone sem preço nem convite de compra. Textos neutros ("o cliente"). Tela segue `docs/regras-ui.md` e a prancha (telas 3 a 5).
- Migration: reler os números na `main` e nos PRs abertos (hoje a próxima é 0174; a 0171 está no PR 577). Merge com migration só com o ok do Fernando.
- Testes só em banco `_test` (`bash scripts/test-db-nuvem.sh`).

## Peças de vidro

| Uso | Peça (`src/components/`) |
|---|---|
| Ligar a IA e não cadastrados | `ui/Switch`, em cartão com `ui/GlassFill parado` |
| Sozinha, Pede ok, Não faz | `ui/Abas` (`Abas`, `Aba`, `AbaRotulo`) |
| Botões e atalhos | `ui/Botao`, `BotaoLink` |
| Folhas (recado, teste) | `Drawer` de `ui/Gaveta` com `ui/AdaptiveSheet`; X por `SidePanelClose` |
| Campo do recado e do teste | `ui/CampoVidro`; `ui/CorpoConversa` na conversa |
| Consumo do mês | `ui/Tubo` e `ui/Contador` |
| "Teste antes de ligar", "Assumir conversa" | `ui/Pergunta` |
| Faixa "IA atendendo", "Teste" e "IA parou" | `ui/FaixaVidro` |
| Salvar e avisos | `useSalvo` e `notify` |

Peça baixada à parte vai em `ui/Reserva`. E2E de vidro segue os specs `vidro-*`: um com `motorSemDesenho(context)` e um com `semWebGL2`.

## Review Focus
- "Sim" repetido ou em duas mensagens seguidas: um agendamento só (Tarefa 3).
- A dona responde pelo celular enquanto a IA pensa: a resposta da IA é descartada (Tarefa 5).
- "Sim, mas às 16h": não grava a proposta das 15h (Tarefa 4).
- Eco da resposta da própria IA pelo webhook: não conta como a dona escrevendo (Tarefa 5).
- Worker cai no meio: a conversa volta para a fila e nada é gravado duas vezes (Tarefa 5).

## Tarefas

| PR | Tarefa | Entrega testável |
|---|---|---|
| 1 | [1. Banco, acesso e chaves](tarefa-1.md) | O painel do dono libera uma conta e desliga tudo |
| 1 | [2. Tela e botão em Ajustes](tarefa-2.md) | A dona liga, escolhe níveis e salva |
| 2 | [3. Gravação reaproveitada do link](tarefa-3.md) | Agendar, remarcar e cancelar com autor IA |
| 2 | [4. Agente e bateria de conversas](tarefa-4.md) | 40 casos contra o modelo de verdade |
| 2 | [5. Entrada, fila e limites](tarefa-5.md) | Mensagem do WhatsApp vira resposta |
| 3 | [6. Avisos e Pendências](tarefa-6.md) | Push, sino e aprovação "Pela IA" |
| 3 | [7. Conversa e teste no app](tarefa-7.md) | Assumir, devolver e testar sem gravar |
| 3 | [8. Privacidade, limpeza e fichas](tarefa-8.md) | Apaga em 30 dias; documentação em dia |
| 4 | [9. Piloto e venda](tarefa-9.md) | Critérios medidos e pacote à venda |

Um PR por vez, cada um a partir da `main` atualizada. Ao fim de cada PR: `pnpm typecheck && pnpm lint && pnpm test`, `graphify update .` e PR rascunho. Os PRs 1 a 3 podem ir ao ar com tudo desligado.

**Desligar em emergência:** painel do dono > Suporte > "Agenda automática" > desligar. Vale na mensagem seguinte, sem deploy.
