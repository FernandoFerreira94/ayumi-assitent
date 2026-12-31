# Agenda sem internet: plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** abrir o Bubbly sem conexão e consultar os atendimentos de hoje e amanhã.

**Architecture:** com o app aberto, um componente invisível busca hoje e amanhã numa rota com sessão e guarda no `localStorage`. O service worker entrega uma página estática (`public/offline.html`, sem React: os chunks não ficam em cache) que lê essa cópia. A saída da conta e a tela de login apagam a cópia.

**Tech Stack:** Next.js 16, service worker, `localStorage`, Vitest, Playwright. Nenhuma dependência nova, sem migration.

**Spec:** `docs/superpowers/specs/2026-12-29-lacunas-concorrentes-design.md` (item agenda offline) e a prancha aprovada em 31/12.

## Global Constraints

- Só consulta; só hoje e amanhã. Dados: primeiro nome, serviço e horários (`buildWidgetPayload`). Nunca telefone, valor ou observação.
- Profissional vê só a própria agenda (mesma regra do widget).
- A cópia é apagada ao sair, excluir a conta, trocar de conta, perder a sessão (401) e ao abrir o `/login`.
- Textos da prancha: "Sua agenda"; "Cópia salva hoje às HH:MM"; "Sem internet. Dá para consultar, mas não para marcar nem mudar."; "Tentar de novo".
- Todo texto vindo da cópia entra por `textContent`.

**Fora deste plano:** o app da loja não usa service worker (`ServiceWorkerRegister`) e abre `mobile/www/offline.html`, de outra origem. Levar a agenda para lá pede plugin e build novo: vai num plano próprio.

## Review Focus

- Cópia de ontem: "amanhã" vira "Hoje"; de dois dias atrás não aparece.
- Resposta que chega depois de sair da conta não regrava a cópia.
- Conta nova no mesmo aparelho nunca vê a cópia da anterior, mesmo se a busca falhar.
- Cópia corrompida ou `localStorage` bloqueado: aviso simples, sem erro.
- Nome ou serviço com HTML aparece como texto.

### Task 1: rota da cópia

**Files:** Modify `src/features/atalhos/device-key.ts`, `src/features/widget/server.ts`; Create `src/app/api/agenda/copia/route.ts`; Test `tests/db/widget.test.ts`

**Interfaces (produz):** `agendaScope(m: Membership): Promise<{ professionalId?: string } | null>`; `agendaDoisDias(tenantId, professionalId, now): Promise<WidgetPayload>`; `handleAgendaCopy(userId: string | null): Promise<Response>` (200 payload, 401 `{erro:"desligado"}`, 500).

- [x] Testes: dona recebe Ana e Bia; `u-prof-a` só Ana; `u-prof-sem`, `u-sem-vinculo` e `null` recebem 401; `Cache-Control` contém `no-store`.
- [x] Ver falhar, implementar, ver passar, commit.

### Task 2: guardar e apagar no aparelho

**Files:** Create `src/features/offline/copy.ts`, `src/features/offline/OfflineCopy.tsx`; Modify `src/app/(app)/layout.tsx`, `src/features/native/device-link.ts`, `src/app/login/page.tsx`; Test `tests/unit/offline-copy.test.tsx`

**Interfaces (produz):** `OFFLINE_KEY = "bubbly:agenda-offline"`, valor `{ owner: string; agenda: WidgetPayload }`; `saveOfflineCopy(owner): Promise<void>`; `clearOfflineCopy(): void`; `<OfflineCopy owner />`; `<ClearOfflineCopy />`.

- [x] Testes: grava com o dono; outro dono apaga antes de buscar; 401 apaga; 500 e falha de rede mantêm; `clearOfflineCopy` durante a busca impede a gravação; `localStorage` que lança não propaga; `unlinkDeviceOnSignOut` apaga.
- [x] `<OfflineCopy>` busca ao montar, ao voltar ou sair do primeiro plano, no `online` e a cada 5 min visível.
- [x] Ver falhar, implementar, ver passar, commit.

### Task 3: página e service worker

**Files:** Create `public/offline.html`; Delete `src/app/offline/page.tsx`; Modify `public/sw.js` (cache `assist-agent-v2`, `/offline.html` e as duas fontes); Test `tests/e2e/agenda-sem-internet.spec.ts`, `tests/e2e/shell.spec.ts`

- [x] e2e: com service worker, abrir `/agenda` sem rede mostra a cópia; cópia de ontem; cópia velha, ausente ou corrompida mostra "Você está sem internet"; HTML no nome vira texto; sair apaga.
- [x] Ver falhar, implementar, ver passar, comparar com a prancha, commit.

### Task 4: fechar

- [x] Fichas `plataforma.md` e `apps-loja.md`, guia de suporte, roteiro; typecheck, lint, testes afetados; PR.
