# Conversa com a Bubbly e casca do Duet

**Em linguagem simples:** no celular o app ganha um topo com o mascote, uma barra com o campo de conversa em cima das abas, um menu que empurra a página e telas que deslizam. Na tela Conversa a pessoa pede ("marca a Ana amanhã às 14h") e recebe um cartão com dado de verdade; ali também chegam as novidades do salão, para resolver sem sair.

## Quem vê

Variável `DUET`: vazia = só as contas da plataforma (`ADMIN_USER_IDS`); lista de ids = só elas; `on` = todos; `off` = ninguém (`features/duet/flag.ts`). O servidor decide; o cookie `bubbly-duet` só acerta a primeira pintura. Tablet e desktop mantêm o menu lateral, com o item Conversa.

## Casca (`features/duet`)

- `casca.ts`: o topo e a barra moram no layout; cada página entrega o sino e o menu que já buscou (`SinoDaPagina`, `MenuDaPagina`).
- `rumo.ts` decide o movimento (aba = lado; círculo = cresce do botão; voltar = volta) e `mover.ts` marca a transição (`<ViewTransition>` do React). O menu não usa transição de página.
- `mascote.ts`: `falar`, `pensar`, `repouso`. `telas.ts`: cara, frase e sugestões de cada tela. Tela nova no app entra lá.
- **Aba laranja** (`Gaveta.tsx`, dados em `gaveta-dados.ts`, só ao abrir): pendências com os cartões de `/pendencias` (`appointments/PendenciasLista`) e próximos de hoje (`dashboard/ProximosCorpo`). O número vem do menu (`casca.ts`). No Painel substitui a lingueta Próximos. Server action não pode devolver tela pronta: o Next só acha os componentes que a página atual usa.
- **Folha que nasce do item tocado** (`nascer.ts`, ligado em `ui/Gaveta`): vale para toda folha de baixo aberta por toque; puxada com o dedo, fecha como sempre.
- **Desfazer no balão** (`recent-actions/RecentPill`): no lugar da pílula, uma vez por ação; quem já tem aviso com Desfazer não repete.
- Medidas e curvas: `duet.css`.

## Conversa (`features/conversa`)

1. `leitor.ts` lê o texto em código (sem acento, erro de digitação, data, hora, valor). Certeza alta não chama modelo.
2. Só o que sobrou vai ao Haiku (`haiku.ts`), que **lê e escolhe da lista fechada** (`tipos.ts`); nunca escreve a resposta nem grava. Limite por conta em `limite.ts` (`ai_runs`).
3. `resolver.ts` consulta o banco e devolve fala pronta (`falas.ts`), cartão, cara do mascote e sugestões. **Só lê.**
4. Gravar é sempre um toque no cartão, pelas mesmas actions das telas (`gravar.ts`).

A conversa fica **no aparelho**, por conta: 80 falas, 7 dias, apagada ao sair (`store.ts`, `guardado.ts`).

## Novidades

`novidades.ts` junta os avisos do sino (`notifications/load.ts`, mesma regra) com os atendimentos que passaram e ninguém fechou. O cartão é o do sino (`AvisoCard`) com a sugestão de `sugerir.ts` (regra fixa). Resolver aqui some do sino e o contrário (`notifications/lidos.ts`; mensagem de cliente é no servidor). `linha.ts` monta a ordem: "Novo" aparece antes do que chegou depois da última visita (`corte`). `AoVivo.tsx` busca ao abrir, ao voltar e a cada 60 s na conversa.

Abrir o app no celular (`/agenda` sem parâmetro) cai na conversa, uma vez por sessão (`aparelho.ts`).

## Cuidados

- Intenção nova: `INTENCOES`, leitor, `resolver`, `falas` e a bateria (`tests/unit/conversa-bateria`).
- Promoção ativa não é aplicada no agendar pela conversa. Despesa pela conversa não tem Desfazer.
- Microfone: por enquanto é o ditado do teclado.
- Textos ainda só em português (fase 2 de [idiomas.md](idiomas.md)); nomes das abas e do menu já seguem o idioma.
