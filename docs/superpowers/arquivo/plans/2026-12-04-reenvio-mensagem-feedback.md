# Aviso de envio/reenvio de mensagem — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** o botão de cada mensagem da folha "Mensagens para …" mostra spinner ao enviar, check verde "Mensagem enviada" ao dar certo e "Não foi enviada" ao falhar, com toast e anúncio ao leitor de tela.

**Architecture:** extrair o botão para um componente de apresentação (`SendButton`) com estado explícito; `ClientMessagesSheet` guarda o resultado por mensagem (`done`/`failed`) por ~2,5 s. Texto do toast numa função pura.

**Tech Stack:** Next.js/React 19, Tailwind v4 (globals.css), vitest + Testing Library (jsdom).

**Spec:** `docs/superpowers/arquivo/specs/2026-12-04-reenvio-mensagem-feedback-design.md`

## Global Constraints
- Sem dependência nova; spinner = classe `.spin` existente; toast só via `notify` (`src/components/feedback/toast.tsx`).
- Cores: sucesso `bg-ok-bg text-ok`, falha `bg-fail-bg text-fail`. Fonte do botão `text-base font-bold`, alvo `min-h-12`.
- `prefers-reduced-motion: reduce` = sem giro e sem desenho/pop do check.
- Textos pt-BR neutros ("o cliente"); primeiro nome do cliente nos textos.

## Review Focus
- Tocar Reenviar duas vezes rápido: o 2º toque não pode disparar outro envio (botões travados enquanto `busy`).
- Fechar a folha durante os 2,5 s: o timer não pode dar setState em componente desmontado (limpar no unmount).
- Enviar a outra mensagem enquanto a 1ª mostra "Mensagem enviada": cada item mostra só o próprio resultado.
- Erro com "Tentar de novo" no toast: o retry volta a mostrar spinner/resultado normalmente.
- Leitor de tela: o resultado é anunciado uma vez (aria-live polite), não a cada render.

---

### Task 1: `SendButton` + texto do toast

**Files:**
- Create: `src/features/messaging/ui/SendButton.tsx`
- Modify: `src/app/globals.css` (keyframes do check, perto de `.spin` ~linha 1055)
- Test: `tests/unit/send-button.test.tsx`

**Interfaces — Produces:**
- `export type SendState = "idle" | "sending" | "done" | "failed"`
- `export function SendButton(props: { state: SendState; sent: boolean; disabled: boolean; onClick: () => void }): JSX.Element`
  - idle: ícone `refresh` + "Reenviar" (sent) ou ícone `message` + "Enviar agora" (não sent); classe `btn-glass`/`btn-tint` como hoje.
  - sending: `<span className="spin" aria-hidden>` + "Enviando…", `aria-busy="true"`, disabled.
  - done: `bg-ok-bg text-ok`, SVG de check com classe `send-check` + "Mensagem enviada", disabled.
  - failed: `bg-fail-bg text-fail`, ícone `alert` + "Não foi enviada", disabled.
- `export function sentToast(which: "booking" | "confirm", resend: boolean, first: string, deposit: boolean): string`
  - booking: "Mensagem de agendamento enviada para X" / reenvio "Agendamento enviado de novo para X"
  - confirm+deposit: "Cobrança do sinal enviada para X" / "Cobrança do sinal enviada de novo para X"
  - confirm: "Pedido de confirmação enviado para X" / "Mensagem enviada de novo para X"

- [ ] Step 1: teste `send-button.test.tsx`: para cada estado, `render(<SendButton …/>)` e `getByRole("button")` tem o texto esperado ("Reenviar", "Enviar agora", "Enviando…", "Mensagem enviada", "Não foi enviada"); sending/done/failed estão `toBeDisabled()`; sending tem `aria-busy="true"`; `sentToast` devolve as 6 frases acima com first="Colinas".
- [ ] Step 2: `pnpm vitest run tests/unit/send-button.test.tsx` → FAIL (módulo não existe).
- [ ] Step 3: implementar. CSS: `.send-check path { stroke-dasharray: 30; animation: booking-check .35s var(--ease) both }` + pop leve no svg (reusar `booking-pop`); dentro de `@media (prefers-reduced-motion: reduce)` desligar animação de `.send-check *` e `.spin` dentro do botão (`animation: none`).
- [ ] Step 4: rodar de novo → PASS.
- [ ] Step 5: commit `feat(mensagens): botão de envio com spinner, check e falha`.

### Task 2: ligar na folha

**Files:**
- Modify: `src/features/messaging/ClientMessagesSheet.tsx` (`send`, `Item`)

**Interfaces — Consumes:** `SendButton`, `SendState`, `sentToast` da Task 1.

- [ ] Step 1: no componente, `const [result, setResult] = useState<{ which: Which; ok: boolean } | null>(null)`; timer de 2500 ms em `useEffect` dependente de `result` limpa para `null` (cleanup no unmount).
- [ ] Step 2: `send(which)`: guarda `resend = which==="booking" ? !!data?.booking.sentLabel : !!data?.confirm.sentLabel` antes de enviar; no sucesso `setResult({which, ok:true})` + `notify.success(sentToast(...))`; na falha `setResult({which, ok:false})` + o `notify.error` de hoje.
- [ ] Step 3: `Item` recebe `state: SendState` (sending se `busy===which`, senão done/failed pelo `result`, senão idle) e troca o `<button>` final por `SendButton` (`disabled={blocked || !!busy}`). Manter a pergunta "Mandar de novo?".
- [ ] Step 4: em cada `Item`, `<p role="status" aria-live="polite" className="sr-only">` com "Mensagem enviada para {first}" / "Mensagem não foi enviada" quando o estado é done/failed, vazio caso contrário.
- [ ] Step 5: `pnpm typecheck && pnpm lint && pnpm vitest run tests/unit/send-button.test.tsx tests/unit/message-delivery.test.ts` → tudo verde.
- [ ] Step 6: commit `feat(mensagens): aviso de reenvio na folha de mensagens`.

### Task 3: ficha do módulo
- [ ] Atualizar `docs/modulos/whatsapp.md` (seção das mensagens manuais) com uma linha sobre o retorno do botão. Commit `docs`.
