# Evolution API 2.3.7 com a correção da "surdez" depois de "stream errored out" (ack class=status).
# O WhatsApp passou a mandar stanzas <status> que o Baileys 7.0.0-rc.9 nunca confirma; ~50 min depois o
# servidor derruba a conexão e segura as mensagens recebidas. Confirmar a stanza resolve.
# Issue: https://github.com/evolution-foundation/evolution-api/issues/2778 (correção ainda não lançada).
# Remover este arquivo quando sair versão oficial com a correção.
FROM evoapicloud/evolution-api:v2.3.7
COPY patch-status-ack.cjs /tmp/patch-status-ack.cjs
RUN node /tmp/patch-status-ack.cjs && rm /tmp/patch-status-ack.cjs
# Celular sem notificação com o número conectado: o Baileys marca a sessão como online a cada creds.update.
COPY patch-presence.cjs /tmp/patch-presence.cjs
RUN node /tmp/patch-presence.cjs && rm /tmp/patch-presence.cjs
