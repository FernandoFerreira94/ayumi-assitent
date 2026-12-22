# Primeiro acesso clean, saída do Instagram e tour por página

Data: 16/12/2026 · Estado: **proposta, aguardando aprovação do Fernando** · Nada implementado.
Prancha: `Projetos\bubbly\prancha-primeiro-acesso-instagram-tours.html`
Plano: `docs/superpowers/arquivo/plans/2026-12-16-primeiro-acesso-instagram-tours.md`

## O que o Fernando pediu (16/12)

1. Primeiro acesso: "deixa apenas os título e adicione um button link com essas instruções [...] menos informação e mais orientação".
2. Instagram: detectar, e "assim que fizer o login" levar para o navegador. No Android, mostrar o link da Play Store. A tela "Abra no navegador para instalar" "ficou confusa".
3. "Quando eu entrar nas páginas de financeiro cliente pagamentos equipe recurso quero que tenha um tour rápido explicado direto a página."

O accordion do card "Monte sua equipe" está em outra thread e não entra aqui.

## Por que (leitura nossa)

Quem chega pelo anúncio ou pela bio do Instagram está no celular, com pressa, e encontra nove telas com parágrafo.
Sucesso: a pessoa termina a entrada sem ler parágrafo, sai do Instagram com um toque e sem entrar de novo, e entende cada página em dois balões.

## Como é hoje

- Cada tela da entrada usa `EntryScreen`, com selo, título, parágrafo, ações, nota e "Sair e terminar depois".
- `isInAppBrowser` (`features/install/platform.ts`) já reconhece Instagram, Facebook, TikTok e outros. Só é usado no penúltimo passo da entrada, depois de a pessoa ter preenchido tudo.
- Cada navegador guarda o próprio login. Quem sai do Instagram hoje precisa entrar de novo (a tela atual até diz "Entre de novo").
- Já existe código de uso único (`features/native/handoff.ts`, plugin `oneTimeToken`, 3 min) para passar a sessão ao app da loja.
- O tour é um só, de 2 balões, marcado em `memberships.tour_done_at`.

## Limites de cada sistema

| | O que dá | Certeza |
|---|---|---|
| Detectar o Instagram | Sim, pelo user agent | Já em uso no código |
| Android: abrir no Chrome | Botão com `intent://`. Precisa de toque: sem toque, o próprio Chrome bloqueia | Documentado para o Chrome; **dentro do Instagram falta testar em aparelho** |
| iPhone: abrir no Safari | Não há forma oficial. `x-safari-https://` tem relatos de funcionar no iOS 17 e 18 | **Dentro do Instagram falta testar em aparelho** |
| Menu ••• do Instagram | Abre no navegador o endereço que está na tela | Falta confirmar que leva o endereço atual com o código |
| Login do Google dentro do Instagram | O Google bloqueia login em navegador embutido (erro 403 `disallowed_useragent`) | Regra do Google; relatos com Instagram |

Por isso o plano começa por um teste curto no aparelho do Fernando, e a instrução do menu ••• fica sempre visível.

Fontes: [Chrome, intents](https://developer.chrome.com/docs/android/intents), [Google, login em webview](https://developers.googleblog.com/en/upcoming-security-changes-to-googles-oauth-20-authorization-endpoint-in-embedded-webviews/), [WebKit 240025](https://bugs.webkit.org/show_bug.cgi?id=240025), [esquema do Safari](https://christiantietze.de/posts/2023/05/safari-for-mac-url-scheme).

## Caminhos considerados

### Frente 1: onde fica a instrução
- **A. Botão-link "Como funciona?" que abre uma folha (recomendado).** Tela só com título e ação; um lugar só no código (`EntryScreen`). Perde: um toque a mais para quem quer ler.
- B. Texto que expande na própria tela. Sem folha, mas a tela pula e volta a ficar cheia.
- C. Só cortar o texto. Mais simples, mas some a explicação de avisos, agenda e localização.

### Frente 2: quando sair do Instagram
- **A. Logo após o login, levando a sessão num código de uso único (recomendado; é o pedido).** A pessoa não entra de novo. Perde: uma rota nova que cuida de sessão, com teste próprio.
- B. Antes do login. Sem código de sessão, mas pede para sair antes de a pessoa ver qualquer coisa.
- C. Após o login, sem levar a sessão. Menor, mas obriga a entrar duas vezes, parte da confusão atual.

### Frente 3: onde guardar "já viu"
- **A. Coluna `memberships.page_tours_seen` (recomendado).** Vale em todos os aparelhos. Perde: uma migration.
- B. `localStorage`. Sem migration, mas repete em cada aparelho e navegador (inclusive ao sair do Instagram).
- C. Aproveitar `tour_done_at`. Não separa as páginas.

## Desenho

### Frente 1: primeiro acesso

Regra: **título, conteúdo da tela, um botão principal e o link "Como funciona?"**. O link abre a folha padrão com o texto que hoje está na tela e as notas. Sem texto, sem link. Selo e notas saem da tela. Avisos de erro ou permissão negada continuam visíveis, porque orientam o que fazer.

| Tela | Título | Na tela | Vai para "Como funciona?" |
|---|---|---|---|
| Você | Como você se chama? | nome e sobrenome | é assim que o Bubbly fala com você; muda em Meu perfil |
| Seu salão | Agora, o seu estabelecimento | formulário atual | nome e endereço vão nas mensagens e no convite |
| Assistente | Escolha seu assistente | mascotes | aparece no app e nos avisos; troca depois |
| Trazer clientes | Quer trazer seus clientes? | cartão atual | você escolhe quais contatos entram |
| Horários | Quando você atende? | semana atual | a agenda só oferece vagas nesses horários; muda em Expediente |
| Mensagens | Suas mensagens já estão prontas | link "Ver e editar mensagens", que abre a central na própria tela | só saem depois de conectar o WhatsApp |
| Avisos | Saiba na hora quando o cliente responder | desenho | quando avisamos; muda em Ajustes |
| Agenda | Quer juntar com a agenda do celular? | desenho e as três escolhas | o que vai e o que fica bloqueado |
| Localização | Quer ver a previsão do tempo da sua cidade? | desenho | usamos só a cidade, não seguimos você |
| O que o Bubbly faz | Tudo o que o Bubbly faz por você | cartão com título e exemplo, sem parágrafo | nada |
| Instalar | Instale o Bubbly no celular | desenho; o botão principal é "Instalar agora" (Android) ou "Ver como instalar" | os três passos, na folha que já existe |
| Pronto | Tudo pronto, Carla! | resumo | nada |

Decisões nossas, para o Fernando conferir:
- "Sair e terminar depois" fica só nas telas obrigatórias (Você, Seu salão, Horários). Nas opcionais já existe "Pular".
- O título da Localização muda porque, sem o parágrafo, "A Bolha olha o tempo por você" não diria que pedimos a cidade.
- O título de Mensagens muda porque "já estão ativas", sem o parágrafo, daria a entender que já estão saindo.

### Frente 2: saída do Instagram

1. A pessoa entra pelo navegador do Instagram. O `/entrar` percebe e mostra `/abrir`, antes do primeiro acesso.
2. `/abrir` dentro do Instagram:
   - **Android:** título "Baixe o Bubbly". Botão principal "Baixar na Play Store". Segundo botão "Abrir no Chrome".
   - **iPhone:** título "Continue no Safari". Botão "Abrir no Safari". Uma linha: "Não abriu? Toque em ••• e em Abrir no navegador." Link "Copiar link".
   - Nos dois: "Continuar por aqui", que segue para o destino normal. Ninguém fica preso.
3. `/abrir?c=<código>` no Safari ou Chrome mostra "Continuar como Carla" com um botão. O toque abre a sessão e segue para onde a pessoa ia (convite, plano escolhido ou primeiro acesso).
4. Código vencido ou usado: vai para o login normal, com o aviso "O link venceu. Entre de novo."

Segurança:
- Código aleatório de 32 bytes, guardado só como hash, uso único, 3 minutos. A tela renova enquanto está aberta.
- Abrir o endereço não consome o código nem abre sessão; só o toque. Isso evita prévia de link gastar o código e evita que um link mandado por terceiro entre sozinho em outra conta.
- "Copiar link" copia o endereço **sem** o código: link colado em conversa não dá acesso à conta.
- Destino só interno. Código não vai para log. Página com `no-store` e `no-referrer`.

Também muda:
- A tela "Abra no navegador para instalar" deixa de existir.
- No Instagram, o ícone de download do topo leva a `/abrir`, em vez de ensinar passos do Safari que ali não funcionam.
- "Entrar com Google" dentro do Instagram: no Android, o botão abre o Chrome no login; no iPhone, tenta o Safari e mostra a linha do menu •••. Sem isso, quem usa Google pode nem chegar ao passo 1. Só entra se o teste confirmar o bloqueio.

Links do cliente (`/s`, `/p`, `/c`, `/mapa`) não mudam.

### Frente 3: tour por página

Mesmo visual do tour atual: 2 balões, "Pular", destaque no ponto certo. Abre uma vez por pessoa, por página, inclusive para contas antigas.

| Página | Balão 1 | Balão 2 |
|---|---|---|
| Financeiro | **Seu mês em um número.** Ganhos menos despesas. (Resumo) | **Gastou? Lance aqui.** O saldo se ajusta sozinho. (Nova despesa) |
| Clientes | **Traga seus clientes.** Do celular, do Google ou um por um. (Importar e Novo) | **Ache em segundos.** Procure por nome ou telefone. (Busca; os filtros não aparecem no celular) |
| Pagamentos da equipe | **Quanto pagar à equipe.** O total em aberto e o que vence na semana. (Resumo) | **Toque no nome para pagar.** Confira o período e registre. (Próximos pagamentos) |
| Recursos | **Ligue só o que você usa.** Dá para mudar quando quiser. (Lista) | **Comissão no automático.** O Bubbly calcula quanto cabe a cada um. (Comissão) |

Regras:
- Não abre enquanto o tour principal não foi visto, nem por cima de folha aberta por link, busca ou filtro.
- "Pular", "Entendi" e Esc contam como visto.
- "Rever o tour do app", em Ajustes, também libera os tours das páginas.
- Conta encerrada que recomeça vê os tours de novo, como já acontece com o principal.

## Entrega

Três PRs independentes, nesta ordem: **1** primeiro acesso, **2** Instagram, **3** tours. Todos saem da `main`.
Financeiro, Clientes e Recursos já estão na `main`. Pagamentos da equipe só existe na `claude/empresa`: o encaixe dela é um quarto PR, pequeno, para aquela branch.
A migration da frente 3 só roda em produção com OK do Fernando, e antes do deploy do código.

## Fora do escopo

Accordion do card da equipe, mudar a ordem ou o número de telas da entrada, medir conversão, telas do cliente, app iPhone na App Store.

## Perguntas para o Fernando

1. Caminho A nas três frentes?
2. "Pagamentos equipe" foi lido como uma página (Pagamentos, aba Equipe). Se eram duas, entram Pagamentos e Equipe com mais quatro balões.
3. No Android, o botão principal é a Play Store e o Chrome fica em segundo. Confirma?
