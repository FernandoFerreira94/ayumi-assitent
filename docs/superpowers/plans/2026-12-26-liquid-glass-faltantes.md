# Liquid Glass: o que faltava e padrão único. Plano

> Executar com superpowers:executing-plans, na própria sessão, sem segundo revisor (regra do projeto).

**Goal:** aplicar o que faltava das pranchas aprovadas e deixar abas, pílulas, perguntas, salvar e avisos num padrão só, na conta com a chave.
**Architecture:** peças pequenas em `components/ui` que escolhem entre o visual de hoje e o de vidro; a busca e o player ficam em arquivos próprios, baixados só com a chave.
**Tech Stack:** Next 16, React 19, Tailwind 4, motor `components/liquid-glass`, `@ui-sdk/react`.
**Spec:** docs/superpowers/specs/2026-12-26-liquid-glass-faltantes-design.md

## Global Constraints
- Sem a chave: mesma aparência, motor não baixado. Toque de 44 px, campo com 16 px ou mais, textos pt-BR.
- `src/components/liquid-glass/` é cópia fiel do webcode-design `a9436d8`; não editar.
- Sem dependência nova e sem migração. Telefone, texto de busca e áudio nunca vão para log.

## Review Focus
- Profissional busca o nome de um cliente que não é dela: não aparece.
- Resposta da busca chega depois de a pessoa ter mudado o texto: a antiga é descartada.
- Áudio de outro salão ou de mensagem que não é áudio: 404, sem chamar o WhatsApp.
- Dois áudios tocando: o segundo pausa o primeiro.
- Rótulo longo ou com número nas abas em 320 px: não corta nem quebra.

### Task 1: `Abas` e as abas que faltavam
**Files:** create `src/components/ui/Abas.tsx`; modify `globals.css`, ProductsPage, PaymentList, IphoneCalendarCard, MascotChooser; test `tests/unit/abas.test.tsx`.
**Produces:** `Abas({ papel?: "tablist" | "radiogroup" | "group", label, value, antes, className?, children })` e `Aba({ on, antes, className?, children, ...button })`. `antes` = classes de hoje; com a chave, `abas-vidro` + gota.
- [ ] Teste: sem a chave as classes são as de `antes` e não há `data-glass-host`; com a chave há `abas-vidro`, a marca só na aba ligada, e `role`/`aria-*` iguais nos dois.
- [ ] Implementar e trocar as quatro telas. Commit.

### Task 2: Controles de trocar no mesmo formato
**Files:** PeriodChips, ExportSheet, DepositAgenda (período e visão), MessageEditor, MessagesCenter, WhoDoesSection, MyPlan, PayForm, BookingSteps (base do desconto).
- [ ] Trocar por `Abas`/`Aba` mantendo papéis e rótulos. Testes existentes dessas telas passam. Commit.

### Task 3: Pílulas de escolha
**Files:** `GlassSync.tsx` (marca `data-tema-vidro` no `<html>`), `globals.css` (`.escolha`), constantes de pílula das telas.
- [ ] Teste: `GlassSync on` põe e tira o atributo. Regra CSS só sob `[data-tema-vidro]`. Commit.

### Task 4: Aviso "só para consulta" e saldo
**Files:** ReadOnlyBanner, UsageBanner, TopBanner; test `tests/unit/read-only-banner.test.tsx`.
- [ ] Teste: com a chave a faixa é `.faixa-vidro` com o ícone, e `stop` continua `role="alert"`. Commit.

### Task 5: Lupa com clientes e serviços
**Files:** copiar `glass-search.tsx`; create `features/search/data-core.ts` (`searchData(tx, me, q): Promise<{ clients: Achado[]; services: Achado[] }>`, `Achado = { id, title, subtitle, href }`, até 6 de cada), `features/search/actions.ts` (`searchDataAction(q)`), `features/search/BuscaVidro.tsx`; modify SearchHost, ServicesCatalog (`?q=`), `/servicos` e `/meus-servicos`.
- [ ] Testes de banco: recorte da profissional, anonimizado fora, `%` literal, menos de 2 letras = vazio.
- [ ] Teste de tela: vazio mostra "Mais usados"; escolher cliente leva a `/clientes?c=<id>`; sem resultado mostra "Pedir ao suporte". Commit.

### Task 6: Player do áudio
**Files:** `deposit-proofs/media.ts` (`fetchEvolutionMedia` ganha `{ mp4?: boolean }`), create `features/messaging/audio.ts` (`conversationAudio(me, messageId)`), `app/api/conversas/audio/[id]/route.ts`, `features/messaging/AudioBalao.tsx`; modify store (`audio?: true`), ChatSheet, `next.config.ts` (`media-src 'self' blob:`).
- [ ] Testes: rota 401 sem login, 404 fora do salão, do recorte ou sem ser áudio, 502 se não baixou; balão nos três estados; tocar um pausa o outro. Commit.

### Task 7: Perguntas, salvar e datas
**Files:** DepositModeCard, SupportWhatsAppCard (`Pergunta`); ClientRow, RecurringCard, StockMoveSheet, HoursForm, SalonForm, AddressCard, WalletSettingsForm, ProfileForm, MessageEditor, RepliesEditor (`SaveButton`); PeriodChips, PaySheet, DiscountPromos, EditDetailsSheet, EditAppointmentSheet, RescheduleOptions, ClientFixedCard (data).
- [ ] Um por um, com o teste da tela. Commit.

### Task 8: Avisos
- [ ] Levantar toda chamada de `notify` e toda ação sem aviso de erro; corrigir as fora do padrão. Commit.

### Task 9: Conferir e publicar
- [ ] `tests/e2e/vidro-padrao.spec.ts`, capturas lado a lado, fichas, guia do suporte, typecheck, lint, testes, PR, CI verde, merge.
