# Vagas e expediente

Atualizado em 07/12/2026 (main em #384).

**Em linguagem simples:** mostra quando a profissional trabalha (expediente, com pausa) e calcula os horários livres de cada serviço. Dali ela copia um texto pronto com as vagas para divulgar no WhatsApp ou Instagram, e toca numa vaga para já abrir o agendamento. Compromissos do Google e do iPhone entram como ocupados.


**Finalidade:** expediente por dia da semana (com pausa), cálculo dos horários livres por serviço e o "Copiar texto para divulgar" (formatos Padrão e Agenda aberta, horários exclusivos marcados como "(blindagem)" só no texto, listas personalizadas salvas).

## Arquivos
- `features/hours/core.ts` (`getHours`, `saveHours`; sem linha salva usa seg–sáb 09–18), `slots.ts` (livres = expediente − agendamentos − bloqueios − pausa), `actions.saveWorkingHours`, `HoursForm.tsx` (`/ajustes/expediente`).
- Divulgar: `ShareSheet.tsx`, `share-text.ts` (faixas "09:00 às 11:30"), `CustomSheet.tsx` + `custom-actions.ts` (`computeCustomSlots`, `saveCustomList`, `deleteCustomList`), `custom-slots.ts` (turnos pelo horário de início), `slot-lists.ts`.
- `SlotButton.tsx`: tocar na vaga abre o agendamento já preenchido.
- Tela: `app/(app)/vagas` (`PageShell back wide`: seta de voltar no celular desde 26/11; sem serviço cadastrado mostra vazio com "Novo serviço"; só entram serviços com "Mostrar nas vagas" ligado; a duração usada é duração + intervalo do serviço (`bufferMin`) e o intervalo depois de cada atendimento também ocupa a agenda; chama `blocks/external-sync.syncExternalCalendars`, Google e iCloud em paralelo, antes de calcular). "+ Serviço" abre `services/NewServiceSheet` por cima, sem ir para Serviços.

## Dados
- `working_hours` (por dia, com pausa), `slot_lists` (listas personalizadas, `config` jsonb), lê `appointments` e `blocks`.

## Ligações
- **Usa:** appointments, blocks, services, google (eventos importados viram `blocks`).
- **Usado por:** appointments (expediente no dia), calendar, owner-notices (folga e fim do expediente).

## Cuidados
- Mudou regra de expediente: avisos do dia dependem dela (`owner-notices/plan.isDayOff`, `dayEndMin`).
- Texto de divulgação segue o modelo da cliente (semanas, "dd/mm - 09:00 | 10:00"); confira a prévia.
- Testes: `tests/e2e/vagas.spec.ts`, `tests/unit/slots.test.ts`, `share-text.test.ts`, `custom-slots.test.ts`.

## Desktop (18/11)
- `/vagas` com `PageShell wide` (loading também). No `lg`: "Lista personalizada" e "Copiar texto para divulgar" lado a lado; os dias viram grade (`auto-fill, minmax(220px)`) com selo "N vagas". Celular igual.

## Lista de espera (08/12, onda 2)
- Horário livre que serve para alguém da lista vira aviso no sino e push (`features/waitlist`, ver avisos-push.md); "Agendar" no aviso grava o agendamento e tira a entrada da fila (ver agenda.md). Sem tela própria nem ajuste.
- 10/12: aviso mostra a data (`openingLabel`: "Abriu sex 10/12 · 9h"; convite "na sexta, 10/12, às 9h"). Folha `WaitlistSheet` com ícones nos títulos (`TileTitle`).
- 10/12 (oferta pelo WhatsApp): card "Lista de espera" no topo de `/vagas` (`WaitlistCard`, só com gente na fila; "N pessoas · M ofertas esperando resposta") abre `WaitlistQueueSheet`: fila em ordem de chegada (`listQueue`), etiqueta da oferta mais recente (`queue-tag.offerTag`: Oferta enviada / Respondendo / Mudou o dia / Esperando), "Tirar" por linha, "+ Adicionar à lista" (LetterPicker de clientes + `WaitlistSheet`). Nome abre `/clientes?q=<nome>`. A ficha da cliente (`ClientRow`, `loadClientCard`) mostra a mesma etiqueta. Testes: `tests/db/waitlist-queue.test.ts`, `tests/unit/waitlist-queue-sheet.test.tsx`.
