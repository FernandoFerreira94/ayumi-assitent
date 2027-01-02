# Idiomas no Bubbly: desenho (aprovado em 01/01/2027: Brasil, PT, EN e ES)

Plano: `docs/superpowers/plans/2027-01-02-idiomas/`.

## O que foi pedido
Escolher o idioma no primeiro contato, trocar quando quiser em Ajustes, com sugestão pelo país da localização.
A limpeza da tela de login é outra tarefa.

## O que você vai ver
1. **Login**: já abre no idioma do aparelho, sem perguntar nada.
2. **Primeiro contato**: uma tela nova antes do "Seu assistente", com o idioma sugerido já marcado.

```
   Em que idioma a gente conversa?
   (•) Português
   ( ) English
   ( ) Español
   [ Continuar ]
```

3. **Ajustes > Conta > Idioma**: linha com o idioma atual. O toque abre a folha de escolha e o app troca na hora.

## Regras
- **Sugestão**: primeiro o idioma do aparelho. Se não for português, inglês ou espanhol, usa o país, descoberto pelo fuso do aparelho, sem pedir GPS. Motivo: só pelo país, quem está no Brasil receberia sempre português, mesmo com o celular em espanhol.
- **A escolha da pessoa vale sempre**. Mudar de país ou viajar não troca o idioma sozinho.
- **Idioma é por pessoa**: na equipe, cada um usa o seu, em qualquer aparelho.
- **Quem já tem conta** continua em português, sem passar pela tela nova.
- **O que a pessoa escreveu** (serviços, notas, mensagens editadas) nunca é traduzido.
- **Datas** seguem o idioma. **Moeda continua R$** e o horário continua o de Brasília.
- Texto sem tradução aparece em português, nunca em branco, e um teste impede publicar com texto faltando.

## Tamanho real
Contagem automática aproximada: cerca de 6 mil textos (48 mil palavras) no código, sem contar o site. Uns 5 mil estão em telas e mensagens do app; o resto é o painel do dono e a IA de suporte. Por isso vai em fases.

| Fase | O que entra | Quem vê |
|---|---|---|
| 1. Base | Detecção, tela no primeiro contato, Ajustes, login, primeiro acesso e menu | Só a conta WebCode |
| 2. App | Todas as telas, erros, sino, avisos no celular, e-mails e datas | Liberado a todos no fim da fase |
| 3. Cliente final | WhatsApp, página de agendamento, página do sinal e "complete seu cadastro" | Todos |
| 4. Fora do app | Site, Termos e Privacidade, lojas e textos de permissão do iPhone e Android | Todos |

- O idioma só abre para todos no fim da fase 2, para ninguém receber um app metade em português.
- **Fase 3**: o idioma das mensagens é do cliente, não de quem atende. O padrão é português e dá para mudar na ficha do cliente. O sistema também precisa entender a resposta ("yes", "sí, confirmo", "cancelar"). Hoje as regras de leitura são só em português, então isso entra antes de mandar a primeira mensagem traduzida. No número oficial, cada idioma precisa de modelo aprovado pela Meta.
- **Fase 4**: a versão em português dos Termos é a que vale; as outras são traduções de apoio. A mudança nos textos de permissão pede versão nova do app nas lojas.

## Fora do escopo
- Painel do dono (/admin) e os comandos do dono, que continuam em português.
- A IA de suporte no WhatsApp. Pode virar uma fase 5.
- **Vender em outros países.** Traduzir não basta: hoje o fuso é fixo em Brasília, a moeda é R$, o telefone do estabelecimento é brasileiro, o endereço usa CEP e o sinal usa Pix. É um projeto próprio.

## Caminhos considerados
| Caminho | A favor | Contra |
|---|---|---|
| **A. Biblioteca next-intl (recomendo)** | Plurais, datas e checagem de texto faltando prontos; serve para telas e para o servidor de avisos | Uma dependência nova |
| B. Dicionário próprio | Sem dependência | Refazer plural, formatação e checagem, com mais chance de erro |
| C. Tradução automática do navegador | Quase sem trabalho | Não funciona bem no app das lojas, erra termos e não traduz WhatsApp, e-mail nem avisos |

O endereço das páginas não muda por idioma (sem /en/), para não quebrar links, atalhos e notificações.

## Notas técnicas
- Idioma em `memberships.locale` (como o mascote) e espelhado em cookie para o login. Mensagens: `clients.locale`, na fase 3. Migrations só com liberação.
- O projeto usa `cacheComponents`: ler cookie no layout raiz afeta o prerender. A primeira tarefa do plano prova a next-intl nesse cenário antes de converter telas. Se não passar, vale o caminho B.
- O worker não roda dentro do Next: usa o tradutor da biblioteca fora do React.
- `lib/errors.ts` já é um catálogo por código e é o primeiro a converter. `lib/dates.ts` concentra parte das datas, mas há formatação em português espalhada em cerca de 100 arquivos.
- Os testes atuais procuram textos em português. Seguem válidos porque o padrão não muda; entram testes novos para inglês e espanhol nos fluxos principais.

## Riscos
- **Tradução sem revisão humana**: eu traduzo com glossário fixo. Recomendo alguém fluente ler login, primeiro acesso e mensagens antes de abrir a todos.
- **Textos maiores** em botões no iPhone: conferência visual por fase.
- **Custo permanente**: todo texto novo passa a exigir três versões.
