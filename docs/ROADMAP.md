# Roadmap do Bubbly

> Fonte única de "o que já foi feito, o que está andando e o que falta" para colocar o Bubbly em **teste público**.
> Atualizado em **01/12/2026**, com o estado passado pelo coordenador do projeto (PRs até #282), a auditoria de segurança de 13/11 (`../bubbly-auditoria/auditoria-seguranca-producao.md`) e os tópicos do projeto. Os números de PR de 01/12 não foram conferidos direto no GitHub (sem rede na hora da edição).
> O que não deu para confirmar está marcado como **a confirmar**. Ao concluir um item, mova-o para "Feito" com o número do PR.

## Regras já decididas

- **Cadastro:** pelo Google ou por e-mail e senha (#278), restrito a `ALLOWED_EMAILS` até o lançamento público.
- **Lançamento público** só abre com todos os requisitos legais cumpridos (LGPD, termos, verificação do Google).
- **Cobrança:** grátis no lançamento. Começa só cerca de 30 dias depois (`BILLING_STARTS_AT = null` e `BILLING_LIVE = false` até lá).
- **Apple:** inscrição no Apple Developer (Organização) **adiada pelo Fernando** (estava prevista para 01/12). Tudo de iOS depende dela.

---

## 1. Feito

PRs mergeados de #1 a #282 (o #281 ainda está em andamento), de novembro a 01/12/2026.

| Área | O que existe | PRs |
|---|---|---|
| Base e infra | Fundação, multitenancy com RLS, login Google e e-mail/senha, observabilidade, backup por script | #1–3, #9, #12 |
| Deploy | Railway com migration no start; config em IaC (`.railway/railway.ts`): web em `app.bubbly.app.br`, worker, site `bubbly.app.br`, Evolution na rede privada | #16, #17, #141, #247 |
| CI | GitHub Actions rodando migrate, typecheck, lint, vitest e e2e (últimas execuções passando) | — |
| Agenda | Agenda, serviços, expediente, Vagas, bloqueios; Bolha, arrastar, calendário estilo iPhone; aviso do almoço; agendar em 4 passos; conclusão automática | #5, #6, #10, #26, #36, #56, #60, #119, #123, #189, #206, #210, #222, #225 |
| Clientes | Cadastro, importação (Google, .vcf, .csv), ficha com histórico, retorno sugerido, exclusão em lote | #4, #14, #54, #63, #150, #151, #215, #227, #230 |
| Financeiro e Carteira | Financeiro mensal, pagamento no agendamento, extrato, sinal, crédito, pacotes, promoções, Planos | #34, #52, #186, #191, #192, #196, #197, #199, #205, #207, #209, #217, #231 |
| WhatsApp | Lembretes via Evolution, IA que responde, silêncio 21h–6h, Pix copia e cola, sinal pendente, SAIR/VOLTAR | #11, #18, #72, #107, #201, #211, #212, #219, #221, #224, #232, #245 |
| Google Agenda | Sincronização, convites, importação, escopo reduzido a `calendar.events` | #7, #15, #57, #226 |
| iPhone e Siri | Link ICS/webcal, vários calendários, Siri e Atalhos | #115–117, #176, #184, #188, #228 |
| Notificações | Push, avisos do dia, mascotes, sino, avisos nativos | #13, #81, #85, #114, #165 |
| Segurança e LGPD | Excluir conta e dados, exportação, retenção, limites, webhook com HMAC por instância, CSP/HSTS, privacidade e termos completos no site | #108, #132, #134, #164, #220 |
| Painel do dono (/admin) | 2FA, step-up, números reais, tela de feedback | #139, #142, #145, #148, #149, #203, #234 |
| Desktop e tablet | Menu lateral e telas principais no desktop | #133, #168–180 |
| App Android | Casca Capacitor, login Google, contatos, AAB assinado, Google Agenda pelo navegador | #146, #154, #155, #243, #244 |
| Codemagic | Builds Android no plano grátis (`mac_mini_m2`), grupo `firebase` com `GOOGLE_SERVICES_JSON`; workflows `android-debug`, `android-release`, `ios-testflight` | #246, #248 |
| Lançamento | Suporte no app, tour de primeiro acesso, "Grátis durante o lançamento", regra de fundadora, cartão de feedback/NPS | #152, #198, #240 |
| Avisos de deploy | Avisos de deploy e erro via ntfy, funcionando (27/11) | sem PR no repo |
| Suporte | `suporte@bubbly.app.br` criado no Cloudflare Email Routing, encaminhando para o Gmail (27/11) | — |
| Google Play (início) | App criado no Play Console; Detalhes do login (conta de revisão) preenchidos; classificação Livre; público-alvo 18+ (27/11) | — |
| Mensagens e agenda (desde 27/11) | Central de mensagens editáveis, editar agendamento, cliente sem telefone, despesas fixas, mapa | #261–#274 |
| Mascote | Mascote com guarda-chuva conforme o clima | #275 |
| LGPD | Responsável pelos dados com o e-mail `suporte@bubbly.app.br` | #276 |
| Segurança | Isolamento entre salões e limite de uso da IA | #277 |
| Cadastro | Cadastro por e-mail e senha | #278 |
| Editar agendamento | Valor extra no Editar; alerta "avisar a cliente?" (sem checkbox) ao mudar dia/horário; Editar sem travas, com a diferença virando crédito | #279, #280, #282 |
| Google OAuth | **Verificação aprovada em 30/11** | — |
| Google Play | App no **teste interno (versão 3)** | — |
| Desktop | Painel, Clientes e Financeiro prontos | — |
| Marketing | Plano de divulgação pronto; 3 carrosséis do Instagram v2 (`instagram/carrosseis-v2`) | fora do repo |

### Auditoria de segurança de 13/11: situação na main

| Achado | Status |
|---|---|
| C1 fallback `EVOLUTION_INSTANCE` | ✓ Corrigido |
| C2 testes podiam apagar produção | ✓ Corrigido (`tests/db-guard.ts`) |
| A1 sequestro de conta / "esqueci a senha" | ✓ Corrigido |
| A2 tokens do Google em texto puro | ✓ Corrigido (tokens cifrados) |
| A3 LGPD: exclusão e exportação | ✓ Corrigido |
| A4 webhook com segredo único | ✓ Corrigido (HMAC por instância) |
| A5 cabeçalhos de segurança | ✓ Corrigido |
| M1 SSRF pelo push | ✓ Corrigido |
| M2 desconectar não revogava | ✓ Corrigido |
| M3 limites de uso | ◐ Parcial (cota de mensagens, limite da IA no #277; limite por IP só nas rotas de senha) |
| M4 registro de acesso | ✓ Corrigido |
| M5 retenção | ✓ Corrigido |
| M6 verificação do Google | ✓ Aprovada em 30/11 |
| M7 equipe com papéis | ✗ Pendente (depois do lançamento) |
| M8 CI parado | ✓ Corrigido |
| M9 backup com restauração testada | ◐ Backup de 14 dias a conferir pelo Fernando; restauração ainda não testada |
| B1 limites em memória | ? A confirmar |
| B2 worker em série | — Aceitável no piloto |
| B3 fuso fixo UTC-3 | ✗ Não corrigido (aceitável no piloto em SP) |
| B5 logs de erro | ? A confirmar |
| B7 Sentry no navegador | ✓ Corrigido |

---

## 2. Em andamento

| Item | Onde está | Próximo passo | Dono |
|---|---|---|---|
| Site no celular | PR #281: mascote só aparece ao rolar; "Entrar" ao lado do "Testar grátis" | Mergear depois do CI passar | Claude |
| Google Play | **Teste interno (versão 3)** rodando | Teste fechado; produção só depois da regra de lançamento público | Fernando, Claude ajuda |
| Desktop | Painel, Clientes e Financeiro prontos | Pendências, Vagas e Calendário | Claude |
| Marketing | Plano de divulgação e 3 carrosséis do Instagram v2 prontos | Definir o @ do perfil no Instagram | Fernando |
| Sign in with Apple | Decidido login pelo navegador; passos anotados na memória do projeto; branch local vazia | Aguardar a conta Apple (inscrição adiada pelo Fernando), depois Team ID, App ID, Services ID, chave .p8, configuração e botão | Fernando (conta), depois Claude |
| Pagamentos (Mercado Pago) e plano Empresa | Plano em `docs/superpowers/plans/2026-11-15-pagamentos-planos-empresa.md` (não versionado) | Aprovar decisões do plano; implementar perto do fim dos 30 dias grátis | Claude, com OK do Fernando |
| Equipe com várias profissionais | PR #175 (rascunho, parado desde 18/11) | Retomar depois dos pagamentos | Claude |
| Desktop/tablet Fases 2, 3a, 3b | PRs #135, #136, #143 (rascunho, parados desde 15–17/11) | Provavelmente superados por #168–180: revisar e fechar | Fernando decide |
| UX do Suporte e avisos | PR #153 (rascunho, parado desde 16/11) | Revisar ou fechar | Fernando decide |

---

## 3. Falta para o teste público

### Bloqueantes

| # | Item | Por quê | Dono | Depende de |
|---|---|---|---|---|
| B1 | **Como o público entra: decidido "liberado geral" (27/11).** Até lá `ALLOWED_EMAILS` continua valendo; o cadastro só abre quando todos os outros bloqueantes estiverem resolvidos e o Google aprovar a verificação | Sem isso o teste público não começa | Claude implementa a abertura no dia; Fernando dá o OK | B2 a B8 resolvidos |
| B2 | ~~Verificação do Google OAuth (M6)~~ **Aprovada em 30/11** | — | — | — |
| B3 | **Backup diário com restauração testada (M9).** O coordenador informa backup com 14 dias de retenção; falta o Fernando conferir no Railway e testar uma restauração | Perda de dados sem volta | Fernando confere; Claude ajuda no teste de restauração | — |
| B4 | **Contato de suporte/DPO.** Responsável LGPD com `suporte@bubbly.app.br` no #276. **Falta o Fernando testar se o e-mail `suporte@` chega** | Requisito LGPD | Fernando testa | — |
| B9 | **Pendências do Fernando no Railway e contratos:** redeploy do `web` e do `bubbly-site`; aceitar os DPAs (Railway, Anthropic, Sentry, Resend) | O que foi mergeado só vai ao ar com o redeploy; DPA é requisito LGPD | Fernando | — |
| B7 | **Conta de demonstração para o revisor da Play.** Detalhes do login já preenchidos no Play Console (27/11); a confirmar se a conta existe em produção com dados de exemplo e está em `ALLOWED_EMAILS` | A Play exige credencial de acesso na revisão | Fernando confirma; Claude ajuda com dados de exemplo se faltar | — |
| B8 | **Ficha da Play:** Segurança dos dados (contatos, localização, push, IA), URL de privacidade e URL de exclusão de conta | Sem ficha completa não há teste nem publicação | Fernando preenche (classificação Livre e público-alvo 18+ já feitos); Claude cria a âncora `#excluir` na página de privacidade | Conta Play (Organização evita a regra de 12 testadores por 14 dias) |
| B5 | **Variáveis de produção (conferido 27/11).** No web estão e-mail (`RESEND_API_KEY`, `EMAIL_FROM`), IA (`ANTHROPIC_API_KEY`) e push (`VAPID_*`, `FCM_SERVICE_ACCOUNT`); `EVOLUTION_INSTANCE` não existe mais. **Falta `ANDROID_CERT_SHA256`** (App Links); `APPLE_TEAM_ID`, `APNS_KEY` e `APNS_KEY_ID` entram com a Apple | Sem ela, links do app Android abrem no navegador | Fernando copia o SHA-256 da assinatura na Play; Claude grava | Play Console (assinatura do app) |
| B6 | ~~Confirmar que a main está no ar e a migration 0065 foi aplicada~~ **Conferido 27/11:** web e worker no commit do #248 (main); a migração rodou sem erro no start | — | — | — |

### Desejáveis (antes ou logo após abrir)

| Item | Dono | Observação |
|---|---|---|
| Sentry no worker e alertas: erro do worker, WhatsApp desconectado, falha de backup; monitor de uptime | Claude (código); Fernando cria DSN | Sentry já está no web e no navegador |
| Limite de uso compartilhado (M3/B1): limite nas importações e contador fora da memória | Claude | Hoje o limite do Better Auth fica em memória |
| Completar o `.env.example` com todas as variáveis (faltam `ANTHROPIC_API_KEY`, `EVOLUTION_*`, `SENTRY_*`, `VAPID_*`, `ADMIN_USER_IDS`, `ANDROID_CERT_SHA256`, `BACKUP_*`) | Claude | Só nomes, nunca valores |
| Monitorar desconexões do WhatsApp (API não oficial) | Claude | O termo já avisa do risco |
| Incluir Firebase/FCM (e APNs, quando houver iOS) na lista de operadores da política de privacidade | Claude | O Android já usa FCM |
| Remover ou justificar `WRITE_CONTACTS` no AndroidManifest (sem uso de escrita) | Claude | Evita pergunta da Play |
| Fechar o proxy TCP público 5432 dos Postgres no Railway, se ninguém usa de fora | Fernando | `.railway/railway.ts` |
| Confirmar que `BETTER_AUTH_SECRET` e a chave da Evolution foram trocados (foram colados no chat em 05/11) | Fernando | Achado B6 da auditoria |
| CSP com nonce em vez de `'unsafe-inline'` | Claude | Funciona hoje, mas é mais fraca |
| Publicação automática na Play no `codemagic.yaml` | Claude | O primeiro upload é manual de qualquer jeito |
| Fuso por salão (B3) | Claude | Necessário só para venda fora de SP |
| Resend: domínio de envio verificado | Fernando | A confirmar |
| INPI: registro da marca Bubbly | Fernando | A confirmar se já foi iniciado |
| Higiene do repo: apagar `chore/codemagic` local (já mergeada) e `claude/sign-in-apple` vazia; decidir os 2 planos não versionados | Fernando | — |

### Depois do lançamento

| Item | Quando | Dono |
|---|---|---|
| Apple Developer (Organização) | Adiada pelo Fernando (sem data) | Fernando |
| Sign in with Apple, App Store Connect, `APP_STORE_APPLE_ID` no Codemagic, TestFlight | Depois da conta Apple | Fernando + Claude |
| Cobrança via Mercado Pago, `BILLING_STARTS_AT` com data | ~30 dias após o lançamento; depende do Fernando | Claude, com OK do Fernando |
| Equipe com papéis (M7, PR #175) | Depois da cobrança | Claude |
| Dashboard do dono, Bloco 2 (cobrança real) | Depois da cobrança | Claude |

---

## A confirmar

- Se um restore de backup já foi testado (01/12: backup de 14 dias informado, restauração não testada).
- Se os PRs #249 (este roadmap) e #250 (suporte/#excluir) foram mergeados ou superados pelo #276.
- Se o domínio de envio do Resend está verificado.
- Status das contas Play (Organização) e Apple.
- Se os limites em memória (B1) e a limpeza de logs de erro (B5) foram tratados.
- Se o Sentry tem DSN em produção e o que contém `ADMIN_USER_IDS`.
- Situação do INPI.

## Referências

- Configuração: [`docs/CONFIGURACAO.md`](CONFIGURACAO.md)
- Módulos: [`docs/modulos/`](modulos/)
- Planos: [`docs/planos/`](planos/)
- Auditoria: `../bubbly-auditoria/auditoria-seguranca-producao.md` (fora do repo)
- Migrations: `src/db/migrations/` (0001 a 0065, rodadas por `pnpm db:migrate`)
