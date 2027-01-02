# Fase 3: o cliente final

A ordem importa: primeiro entender a resposta, depois mandar mensagem traduzida.

## PR 1: entender a resposta em inglês e espanhol
**Files:** `src/features/messaging/{replies.ts,classify.ts,date-pref.ts,loose-request.ts}`, `src/features/waitlist/answer.ts`, testes `replies*`, `classify*`.
- [ ] `parseIntent(raw, legacy?, locale: Locale = "pt-BR")`. As regras de hoje não mudam para `pt-BR`.
- [ ] Testes antes, no mínimo:
```ts
expect(parseIntent("yes, see you there", false, "en")).toBe("confirm");
expect(parseIntent("I can't make it", false, "en")).toBe("cancel");
expect(parseIntent("can we move it to Friday?", false, "en")).toBe("reschedule");
expect(parseIntent("yes, but can it be at 3?", false, "en")).toBeNull();
expect(parseIntent("don't cancel", false, "en")).toBeNull();
expect(parseIntent("sí, confirmo", false, "es")).toBe("confirm");
expect(parseIntent("no puedo ir", false, "es")).toBe("cancel");
expect(parseIntent("quiero cambiar la cita", false, "es")).toBe("reschedule");
expect(parseIntent("no canceles", false, "es")).toBeNull();
```
- [ ] Sem certeza, devolve `null` e a IA lê; o pedido à IA diz o idioma do cliente. SAIR também aceita `STOP` e `SALIR`. Rodar a avaliação com 20 respostas reais por idioma antes de seguir.

## PR 2: idioma do cliente e mensagens do WhatsApp comum
**Files:** migration `clients.locale` (nulo = português, mesma trava de valores; conferir permissão do `app_user`), `src/features/clients/*`, `src/features/reminders/text.ts`, envios de `src/features/messaging/*`, `reschedule-offers`, `waitlist`.
- [ ] Ficha do cliente: "Idioma das mensagens", padrão Português. Entra na exportação de dados e sai na anonimização.
- [ ] Textos padrão em `messages/*/whatsapp.json`, com as mesmas chaves `{servico}`, `{dia}` e `{hora}`. Datas no idioma do cliente.
- [ ] Texto editado pela pessoa vai como ela escreveu. Nesse caso a ficha avisa: "Suas mensagens editadas saem em português".
- [ ] Testes: cliente `es` recebe o lembrete inteiro em espanhol, sem palavra em português no fim automático; cliente sem idioma recebe exatamente o texto de hoje.

## PR 3: páginas do cliente
**Files:** `src/app/{s,p,c,mapa}`, `src/features/public-booking/*`, `src/app/api/agenda/convite`.
- [ ] Sem login: cookie, senão idioma do aparelho. Botão discreto de idioma no rodapé, com 44 px.
- [ ] Cliente novo que marca em `en` ou `es` fica com esse idioma na ficha; cliente que já existe não muda.
- [ ] Nome de serviço e recados do estabelecimento ficam como foram escritos. Testes de agendar e pagar o sinal em `en`.

## PR 4: número oficial
**Files:** `src/features/messaging/{meta-templates,gupshup-templates,templates}.ts` e a sincronização.
- [ ] Um modelo por idioma (`pt_BR`, `en`, `es`), enviado para aprovação. Enquanto o do idioma não estiver aprovado, sai o de português.
- [ ] Conferir na documentação atual da Meta e da Gupshup os códigos de idioma e o custo antes de enviar. Envio para aprovação é ação externa: só com o ok do Fernando.

A Agenda automática (IA que marca sozinha) responde no idioma do cliente só depois de passar na avaliação por idioma. Até lá, cliente em `en` ou `es` vai para atendimento da pessoa.
