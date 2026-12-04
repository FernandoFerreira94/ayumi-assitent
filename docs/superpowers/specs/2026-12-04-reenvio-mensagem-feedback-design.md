# Aviso de envio/reenvio na folha "Mensagens para …" (design curto)

**Por quê:** ao tocar em Reenviar, o dono não percebe que a mensagem saiu: o botão só troca o texto e o toast
aparece no topo, fora da folha. Ele quer um aviso claro do sistema: spinner, check de aprovado e "mensagem enviada".

**Objetivo:** feedback no próprio botão de cada mensagem (Agendamento, Pedir confirmação/Lembrete/Cobrar sinal),
para "Enviar agora" e "Reenviar".
**Não objetivo:** mudar o envio no servidor, a regra de reenvio, os textos das mensagens ou a pergunta "Mandar de novo?".
**Anti-objetivo:** animação que atrase o próximo toque por muito tempo ou que ignore quem desliga animações.

## Abordagens
1. **Estado no botão + toast (escolhida):** o botão passa por enviando → enviada (verde, check desenhado, ~2,5 s) → normal;
   falha = vermelho "Não foi enviada" por ~2,5 s + toast de erro com "Tentar de novo". Reaproveita `.spin`, `notify` e o
   desenho de check do agendar. Sem dependência nova.
2. Só toast mais forte (ex.: toast dentro da folha): o olho está no botão, e o toast fora da folha é justamente o problema.
3. Overlay de tela cheia como no agendar (Órbita): exagero para reenvio; a regra da marca reserva a animação grande ao agendar.

## Desenho
- Enviando: spinner `.spin` + "Enviando…", botões das duas mensagens travados (`aria-busy`).
- Enviada: botão verde (`bg-ok-bg text-ok`), check SVG com traço desenhado (stroke-dasharray) e leve pop, texto
  "Mensagem enviada". Após ~2,5 s volta para "Reenviar". O `load()` atualiza o chip para "Enviada · agora" com tiques.
- Toast de sucesso continua; no reenvio diz "de novo" (ex.: "Agendamento enviado de novo para Colinas").
- Falha: botão vermelho (`bg-fail-bg text-fail`) com ícone de alerta e "Não foi enviada" por ~2,5 s; toast de erro como hoje.
- Acessibilidade: região `role="status" aria-live="polite"` por item anuncia "Mensagem enviada para X" / erro;
  `prefers-reduced-motion`: sem giro do spinner (ícone parado), sem desenho/pop do check.
- Decisões do builder: duração exata, nomes de classe CSS.
