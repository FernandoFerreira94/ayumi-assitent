# Agenda automática (IA no WhatsApp)

**Atualizado em 27/12/2026.** Base no código; a IA ainda não responde.

IA que vai **agendar, remarcar e cancelar** pelo WhatsApp no plano Individual. Plano em [superpowers/plans/2026-12-27-agente-ia-individual](../superpowers/plans/2026-12-27-agente-ia-individual/README.md). Já existe (parte 1, migration 0174): tabelas `ai_agent_config`, `ai_agent_levels`, `ai_conversations`, `ai_guest_messages`, `ai_usage`, `ai_runs` e `platform_ai_agent` (chave geral e tetos); `features/agenda-ia` (`access.ts`: `none`/`locked`/`ready`; `usage.ts`: 150 conversas por mês); tela **Ajustes > Agenda automática** (só a dona, só conta Individual liberada); liberação com prazo no [admin](admin.md). **Ainda não existe:** quem lê a mensagem e responde (worker), ações da IA e teste dentro do app. A IA das respostas aos lembretes continua como está. A busca de telas não lista a Agenda automática até ela ir à venda (`AUTO_AGENDA_AVAILABLE`).
