# Configuração que depende do Fernando

O código já está pronto e testado com simulações. Falta configurar o que só você pode.

## 1. Google (login + Agenda)

1. Google Cloud Console → novo projeto → **APIs e serviços** → ativar **Google Calendar API**.
2. **Tela de consentimento OAuth**: tipo externo, adicionar os e-mails de teste (Yumi e o seu). Escopos: `.../auth/calendar.events` e `.../auth/contacts.readonly`.
3. **Credenciais** → ID do cliente OAuth (aplicativo da Web).
   - URI de redirecionamento: `https://<seu-domínio>/api/auth/callback/google` (e `http://localhost:3000/api/auth/callback/google` para testes).
4. Guardar `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`.

## 2. Variáveis no Railway (serviço do app)

| Variável                                    | Valor                                           |
| ------------------------------------------- | ----------------------------------------------- |
| `DATABASE_URL`                              | URL do Postgres do Railway                      |
| `BETTER_AUTH_URL`                           | URL pública do app                              |
| `BETTER_AUTH_SECRET`                        | `openssl rand -base64 32`                       |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | do passo 1                                      |
| `ALLOWED_EMAILS`                            | e-mails que podem entrar, separados por vírgula |
| `APPLE_CLIENT_ID`                           | Services ID do Entrar com a Apple               |
| `APPLE_SIGNIN_KEY` / `APPLE_SIGNIN_KEY_ID`  | chave `.p8` do Entrar com a Apple e o id dela   |
| `APPLE_TEAM_ID`                             | Team ID da Apple (a mesma dos avisos do iPhone) |

Sem as quatro variáveis da Apple, o botão "Entrar com a Apple" não aparece.

Comando de release/deploy: `pnpm db:migrate` antes de `pnpm start`.

## 3. Worker de lembretes (segundo serviço no Railway)

- Mesmo repositório, comando de start: `pnpm worker` (usa pg-boss no mesmo Postgres; roda a cada 5 minutos).
- Variáveis: `DATABASE_URL` (igual ao app) + `EVOLUTION_URL`, `EVOLUTION_API_KEY`.
- Sem as variáveis da Evolution o worker sobe e apenas registra "reminders_skipped".
- Lembrete sai 24 h antes do horário, uma única vez por agendamento; se o envio falha, tenta de novo na rodada seguinte.

## 4. Observabilidade e backup

- **Healthcheck do Railway:** caminho `/api/health` (200 só se o banco responde).
- **Sentry (opcional):** crie um projeto Next.js no Sentry e defina `SENTRY_DSN` (servidor) e `NEXT_PUBLIC_SENTRY_DSN` (navegador). Sem DSN fica desligado; os erros sempre saem como JSON nos logs do Railway.
- **Monitor externo:** `.github/workflows/monitor.yml` chama `/api/health` a cada 10 min (`scripts/monitor.sh`, 3 tentativas). Falhou: o job fica vermelho (e-mail do GitHub) e, com o segredo `NTFY_TOPIC_URL` em Settings > Secrets > Actions, avisa o celular. O GitHub desliga agendamentos após 60 dias sem commit no repositório.
- **Backup diário:** serviço cron `bubbly-backup` (imagem `infra/backup/Dockerfile`, `0 6 * * *` = 03:00 de Brasília) grava o dump no bucket `bubbly-backups` em `backups/AAAA/MM/`. Falha avisa o dono pelo ntfy.
  Variáveis: `DATABASE_URL`, `BACKUP_BUCKET`, `BACKUP_ENDPOINT`, `BACKUP_ACCESS_KEY_ID`, `BACKUP_SECRET_ACCESS_KEY`, opcionais `BACKUP_REGION` (padrão `auto`), `BACKUP_KEEP_DAYS` (padrão 14) e `NTFY_TOPIC_URL`.
  Subiu a versão do Postgres: subir junto o `FROM postgres:18-alpine` do Dockerfile.
  Restaurar num banco vazio (o papel `app_user` não vai no dump e precisa existir antes):
  `psql "$DATABASE_URL" -c 'CREATE ROLE app_user NOLOGIN'` e depois `gunzip -c arquivo.sql.gz | psql -v ON_ERROR_STOP=1 "$DATABASE_URL"`.

## 5. Ainda não construído (precisa de acesso externo para testar)

- Receber respostas da cliente (confirmar/remarcar pelo WhatsApp) e o chat com foto: precisam do webhook da Evolution.
- Tela para ligar/desligar lembretes e ajustar a antecedência (hoje fixo em 24 h).
- Notificação push (chaves VAPID).
- Puxar mudanças feitas direto no Google Agenda para o app (hoje a sincronização vai do app para o Google).

## Avisos push (iPhone)
1. Gerar chaves: `npx web-push generate-vapid-keys`.
2. Variáveis no app **e** no worker: `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (também no build), `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (ex.: `mailto:voce@dominio.com`).
3. No iPhone: instalar o app na tela de início (iOS 16.4+), abrir Ajustes > Avisos no celular > Ativar.
4. O worker envia, todo dia às 09h (Brasília), um aviso se houver pendências.

## Importar clientes
- Arquivo `.vcf`/`.csv`: funciona sem configurar nada. No iPhone: Contatos > selecionar > Compartilhar > salvar em Arquivos (ou exportar de planilha/Google Contatos).
- Google Contatos: ative a **People API** no Google Cloud e inclua o escopo `contacts.readonly` na tela de consentimento. Quem já conectou o Google antes precisa sair e entrar de novo para dar a nova permissão.

## Deploy no Railway
A configuração dos serviços fica em `.railway/railway.ts` (Infrastructure as Code). App: build `pnpm build`, start com migração (`pnpm db:migrate && pnpm start`), healthcheck em `/api/health`. Worker (`distinguished-acceptance`): mesmo repositório, start `pnpm worker`, sem healthcheck; o restart "Always" fica no painel (o IaC não controla). O deploy não lê esse arquivo: depois de mudar, rode `railway config plan` e, se não houver nada para destruir, `railway config apply`. No Windows, antes, defina `$env:_` com o caminho do `railway.exe` (ex.: `C:\nvm4w\nodejs\node_modules\@railway\cli\bin\railway.exe`), senão o SDK não acha o CLI.
Variáveis do app: `DATABASE_URL` (`${{Postgres.DATABASE_URL}}`), `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` (a URL pública), `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ALLOWED_EMAILS`.

## WhatsApp por estúdio
Cada estúdio conecta o próprio número em **Ajustes > WhatsApp** (código de pareamento). O app cria a instância `studio-<id>` na Evolution. Variáveis no **app e no worker**: `EVOLUTION_URL` e `EVOLUTION_API_KEY` (a `AUTHENTICATION_API_KEY` da Evolution). Não existe instância de reserva: estúdio sem WhatsApp conectado não envia nada (nunca usa o número de outro salão).

## WhatsApp da própria Bubbly (Bolha, bot de vendas e suporte)

Número dedicado (chip só para isso) na instância fixa `bubbly-suporte` (`SUPPORT_INSTANCE`) da mesma Evolution. É a mesma
das boas-vindas. Enquanto o número não estiver conectado, nada sai nem chega.

1. Em **Admin > Suporte**, salvar o número e tocar em Conectar (código ou QR). O app cria a instância.
2. O webhook é configurado sozinho ao conectar: `https://app.bubbly.app.br/api/whatsapp/bolha?token=<token>`, evento `MESSAGES_UPSERT`.
   O token é o mesmo HMAC por instância dos salões.
3. Variáveis no serviço do app:
   - `BOLHA_DAILY_AI_CAP` — teto de respostas com IA por dia, todos os contatos (padrão 2000).
   - `BOLHA_VIDEO_SIMPLES_URL`, `BOLHA_VIDEO_AGENDA_URL`, `BOLHA_VIDEO_EMPRESA_URL` — MP4 públicos dos vídeos
     de demonstração (sem URL, o bot manda o link do site).

## WhatsApp oficial (Meta Cloud API, plano Empresa)

Sem `WHATSAPP_META_ENABLED=1` nada muda: o webhook responde 200 sem processar e as telas novas não aparecem.

1. Variáveis no **app e no worker**: `WHATSAPP_META_ENABLED`, `META_GRAPH_VERSION`, `META_APP_ID`, `META_APP_SECRET`,
   `META_ES_CONFIG_ID` (Embedded Signup), `META_ES_SOLUTION_ID` (opcional, do parceiro) e `META_WEBHOOK_VERIFY_TOKEN`.
2. Webhook do app da Meta: `https://app.bubbly.app.br/api/whatsapp/meta/webhook`, com o token acima. Assinar os campos
   `messages`, `message_template_status_update`, `template_category_update`, `account_update` e `smb_message_echoes`.
3. **Não** assinar `history` nem `smb_app_state_sync`: trariam conversas antigas e contatos que o Bubbly não usa.
4. Modelo recusado: corrigir o texto em `features/messaging/templates.ts` e editar o modelo na Meta com
   `POST /{template_id}` (o nome não muda); o webhook atualiza o estado e o aviso volta a sair quando for aprovado.

## WhatsApp oficial pela Gupshup

A chave fica **desligada**: sem `WHATSAPP_GUPSHUP_ENABLED=1` o app e o worker não chamam a Gupshup.

- Variáveis no **app e no worker** (os dois leem as duas): `WHATSAPP_GUPSHUP_ENABLED` e `GUPSHUP_PARTNER_TOKEN`
  (token geral do portal de parceiro).
- O token geral vence (cerca de 60 dias): gerar outro no portal e trocar nos dois serviços.
