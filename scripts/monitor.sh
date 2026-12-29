#!/bin/sh
# Confere de fora se o app responde. Uso: monitor.sh <url-da-saude>. Chamado por .github/workflows/monitor.yml.
url="$1"
i=1
while [ "$i" -le "${TENTATIVAS:-3}" ]; do
  # Várias tentativas: um deploy derruba o app por alguns segundos e não é alarme
  [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 15 "$url")" = "200" ] && exit 0
  [ "$i" -lt "${TENTATIVAS:-3}" ] && sleep "${ESPERA:-30}"
  i=$((i + 1))
done
echo "sem resposta de $url"
# O tópico do ntfy é público: nada de dado pessoal no texto
[ -n "$NTFY_TOPIC_URL" ] && curl -s -o /dev/null --max-time 10 -H "Title: Bubbly Admin" -H "Priority: high" -H "Tags: rotating_light" \
  -d "O app da Bubbly não está respondendo." "$NTFY_TOPIC_URL"
exit 1
