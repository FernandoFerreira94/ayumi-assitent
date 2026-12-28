# Comandos do dono pelo WhatsApp

O dono do produto manda ao número de suporte: salvar contato (lead), liberar de 1 a 90 dias de teste, mandar boas-vindas e buscar um contato.

- **Quem manda:** só o número salvo em Admin > Suporte > "Comandos pelo meu WhatsApp" (`platform_support_contact.owner_phone_e164` + `owner_user_id`, do admin que salvou). O número nunca vai para código, log ou registro (repositório público). Vale com a IA de suporte desligada, em PARAR ou em atendimento humano; só texto. Precisa de `ANTHROPIC_API_KEY` na web.
- **Fluxo (`handle.ts`):** o Haiku só lê o pedido (`interpret.ts`, lista fechada, sem ferramentas); `rules.ts` confere telefone, e-mail e dias. Dias grátis e mensagem pedem "sim" (`owner_wa_requests`: um aberto por número, 15 min, usado uma vez, e o "sim" só vale logo depois da confirmação); só salvar é feito na hora. Tetos por dia (São Paulo): 10 liberações e 20 boas-vindas. Textos fixos em `texts.ts`.
- **Gravação (`deps.ts`):** uma transação (pedido, contato, dias, registro `owner_wa_done`); a boas-vindas sai depois, com reserva `notice:boas_vindas_lead:<pedido>`; o aviso ao dono (`notifyOwner`) não leva dado pessoal.
- **Dias antes do cadastro:** ficam em `platform_leads` e entram quando a conta usa o mesmo telefone ou e-mail ([fluxo-e-teste-gratis.md](assinatura/fluxo-e-teste-gratis.md)).
- **Admin:** "Contatos salvos" (50 mais novos, excluir com registro `lead_deleted`). Retenção: contato sem conta 180 dias parado; pedidos 90 dias.
- **Prova da IA:** `pnpm eval:dono` (`tests/eval/comandos-dono-casos.json`). Gasta API, só com o ok do Fernando.
