# Nota do atendimento e curtir aviso: plano

> **Para quem executa:** superpowers:executing-plans, tarefa por tarefa.

**Goal:** o cliente dá de 1 a 5 estrelas à última visita pelo link e o salão vê; a pessoa curte um aviso e o dono vê o total.
**Architecture:** duas tabelas novas com RLS; a nota vive em `public-booking/rating.ts` (separada de `home.ts`, que serve a todos) e só é lida quando o link está em vidro.
**Tech Stack:** Next.js, Drizzle, Postgres, kit `components/liquid-glass`.
**Spec:** `docs/superpowers/specs/2026-12-26-nota-e-curtir-design.md`

## Global Constraints
- Só com a chave; HTML das outras contas igual. Kit copiado de `webcode-design` `a9436d8`, sem editar.
- Nenhum id de agendamento no navegador do cliente. Nada de telefone, token ou nota em log.
- Alvo de toque de 44 px, textos pt-BR neutros, sem mensagem de WhatsApp.

## Review Focus
- Outra visita concluída entre abrir a página e tocar: a nota não pode cair na visita errada (recusa).
- Celular de outro estabelecimento ou cookie vencido: não lê nem grava.
- Estabelecimento sem a chave chamando a ação direto: recusa.
- Toque repetido ou trocar de 3 para 5: uma linha só, vale a última.
- Gravação falhou: a estrela volta ao que era e o aviso aparece.

### Task 1: banco
**Files:** `src/db/migrations/0169_ratings_likes.sql`, `src/db/schema.ts`, `tests/db/ratings.test.ts`
- [x] Teste: estrelas 0 e 6 recusadas; `app_user` de um estabelecimento não lê nem grava nota ou curtida de outro.
- [x] Migration com FK `(tenant_id, appointment_id)`, `CHECK (stars BETWEEN 1 AND 5)`, RLS forçada; `appointmentRatings` no schema.

### Task 2: nota no link
**Files:** `src/features/public-booking/rating.ts`, `src/app/s/[slug]/{actions.ts,page.tsx,BookingFlow.tsx,ClientHomeCard.tsx,VisitRating.tsx}`, kit `glass-rating.tsx`, `tests/db/ratings.test.ts`, `tests/unit/visit-rating.test.tsx`
**Interfaces:**
- `RATING_DAYS = 30`; `type RatingAsk = { date: string; service: string }`
- `pendingRating(slug: string, token: string, now: Date): Promise<RatingAsk | null>`
- `rateVisit(slug: string, token: string, input: { date: string; stars: number }, now: Date): Promise<ActionResult>`
- `rateVisitAction(slug: string, date: string, stars: number): Promise<ActionResult>`
- [x] Testes de banco: última visita em 30 dias pergunta; 31 dias, já com nota, sem visita ou token ruim, não; dia diferente = `NOT_FOUND`; sem chave = `NOT_FOUND`; duas notas = uma linha com a última.
- [x] Teste da peça: tocar na 4ª estrela chama a ação com 4 e mostra "Obrigado pela nota!"; erro volta a "sem nota".
- [x] Implementar.

### Task 3: o salão vê
**Files:** `clients/history.ts`, `clients/actions.ts`, `clients/HistorySheet.tsx`, `appointments/core.ts` (`listDay`), `AgendaDay.tsx`, `AppointmentCard.tsx`
- [x] Teste: `clientHistoryPage` traz `stars`; o cartão mostra "Nota do cliente: 4 de 5"; sem nota, nada muda.

### Task 4: curtir
**Files:** `support/{core,actions,admin}.ts`, `support/ui/{AvisosPilha,CurtirAviso}.tsx`, `app/admin/avisos/page.tsx`, kit `glass-like.tsx` e `glass-counter.tsx`
**Interfaces:** `likeNotice(tx, tenantId, userId, noticeId, on: boolean)`, `likePlatformNotice(id, on)`, `noticeLikeCounts()`, `liked: boolean` em `liveNoticesFor`.
- [x] Testes: curtir duas vezes conta 1, desfazer volta a 0; coração só com a chave e fora dos importantes.

### Task 5: fechar
- [x] tsc, ESLint, unit, `tests/db` dos arquivos tocados, capturas no celular, fichas `agendamento-online/pagina-publica.md`, `suporte.md`, `clientes.md`, `liquid-glass.md`, PR.
