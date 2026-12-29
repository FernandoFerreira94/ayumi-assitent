# Cliente com telefone de fora do Brasil

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** cadastrar, importar, achar e mandar mensagem para cliente com número de outro país.

**Architecture:** número que começa com `+` e não é `+55` é guardado como veio (E.164). Sem `+`, tudo continua brasileiro. Só os caminhos de **cliente** mudam.

**Spec:** `docs/superpowers/specs/2026-12-29-lacunas-concorrentes-design.md` (onda 2)

## Abordagens
- **`+` na frente marca o número estrangeiro (escolhida):** sem campo novo, sem migration, o Brasil digita como hoje.
- Seletor de país com bandeira: mais descoberta, mas toque a mais para quase todo mundo e uma lista para manter.
- Biblioteca de telefones (libphonenumber): valida por país, mas é dependência pesada para pouco uso.

## Global Constraints
- Sem migration, sem dependência nova.
- Estrangeiro: 8 a 15 dígitos depois do `+`.
- `toE164` e `maskPhone` não mudam (WhatsApp do estabelecimento, equipe, suporte e link público seguem só Brasil; o link público evita disparo de código para fora).

## Review Focus
- `+1 415 555 2671` hoje vira um número brasileiro errado: tem de sair `+14155552671`.
- `+55` colado continua virando o mesmo número brasileiro.
- Número sem `+` nunca vira estrangeiro.
- Editar cliente estrangeiro e salvar sem mexer não altera o número.
- Busca da profissional pelo número estrangeiro completo.

### Task 1: regras puras
**Files:** `src/lib/phone.ts`, `src/features/clients/core.ts` (`fullPhoneOf`); Test `tests/unit/phone.test.ts`.
**Interfaces:** `toClientE164(value: string): string | null`; `maskClientPhone(value: string): string` (com `+` na frente: `+` e até 15 dígitos; senão `maskPhone`); `phoneLabel` mostra estrangeiro como está; `CLIENT_PHONE = /^\+(55\d{10,11}|(?!55)[1-9]\d{7,14})$/`.
- [ ] Testes falhando para cada item do Review Focus que é puro; rodar; implementar; rodar; commit.

### Task 2: ligar nos caminhos de cliente
**Files:** `features/clients/{schema.ts,ContactFields.tsx,NewClientSheet.tsx}`, `features/contacts/{parse.ts,google.ts,schema.ts,ImportSheet.tsx}`, `features/messaging/actions.ts` (usa `phoneLabel`: conserta o "(55) 12981-…"); `docs/modulos/clientes.md`.
- [ ] Teste falhando (`clientInput` e importação de `.csv` com número estrangeiro); implementar; typecheck, lint, testes afetados; commit.
