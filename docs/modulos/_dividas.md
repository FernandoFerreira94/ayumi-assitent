# Fora da main, dívidas e furos

Tabela de módulos: [README.md](README.md).

## Fora da main (17/11/2026)

- **Desktop/tablet Fases 2, 3a e 3b**: PRs rascunho #135, #136, #143. **Revisão de UX do suporte**: PR rascunho #153.

## Dívidas e furos conhecidos (auditoria 17/11)

| Item | Onde | Risco |
| --- | --- | --- |
| IA recebe texto cortado em 500 de mensagens até 1.000 | `messaging/quota.AI_TEXT_MAX` × `ai-policy.AI_MAX_CHARS` | Baixo: classificação com metade da mensagem |
| Fuso fixo UTC-3 | `lib/dates.ts` | Baixo hoje; quebra salão fora de Brasília (AM, MT, AC, Fernando de Noronha) |
| `support_messages` sem retenção própria | `retention/run.ts` | Baixo: LGPD pede prazo |
| `sendTestNotice` sem tela | `owner-notices/actions.ts` | Código morto |
| Log com `console.error(JSON.stringify(...))` fora de `lib/log` | `reminders/run.ts` | Baixo: foge do padrão de log |
| Migrations repetidas (`0026`, `0029`) e buracos | `db/migrations` | Ordem por nome; risco de conflito com a branch de pagamentos |
| ~100 branches remotas antigas (`f*`, `feat/*`, `claude/project-thread-*`) | GitHub | Ruído; apagar só com pedido escrito do usuário |
| Push nativo (FCM/APNs) inexistente | `apps-loja.md` | App da loja no iPhone sem notificação |
| Cobrança híbrida (IAP + site) decidida em 16/11 × regra "app não vende nada" | `apps-loja.md` | Rever ao implementar billing |
| Problema antigo "Google pede reconectar sempre" | `google.md` | Sem confirmação de que foi resolvido |
