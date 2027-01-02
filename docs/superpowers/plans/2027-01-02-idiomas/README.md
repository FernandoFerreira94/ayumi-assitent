# Idiomas (PT, EN e ES) · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Uma sessão Sonnet por PR executa em ordem e se autocheca. Passos com checkbox.

**Goal:** a pessoa usa o Bubbly em português, inglês ou espanhol, escolhe no primeiro contato e troca em Ajustes.

**Architecture:** next-intl sem idioma no endereço. O cookie `bubbly_lang` diz o idioma da página; `memberships.locale` guarda a escolha da pessoa e alinha os aparelhos. Textos em `messages/<idioma>/<modulo>.json`, entregues ao navegador como arquivo em cache, não dentro de cada página.

**Tech Stack:** Next 16.4.5, `next-intl@4.17.5`, `use-intl@4.16.2` (worker).

**Spec:** `docs/superpowers/specs/2027-01-02-idiomas-design.md`

| Fase | Arquivo | PRs | Quem vê |
|---|---|---|---|
| 1. Base | [tarefa-1](tarefa-1.md) a [tarefa-5](tarefa-5.md) | 1 | Conta WebCode |
| 2. App | [fase-2.md](fase-2.md) | 9 | Todos, no último PR |
| 3. Cliente final | [fase-3.md](fase-3.md) | 4 | Todos |
| 4. Fora do app | [fase-4.md](fase-4.md) | 3 | Todos |

## O que já foi provado (protótipo descartado)

- next-intl com `cacheComponents`: o build passa, com o provedor dentro de `<Suspense>` no layout raiz. Ler o cookie fora do `Suspense` quebra o build.
- `/login` respondeu nos três idiomas pelo cookie, no servidor e no navegador, sem erro no console.
- 41 testes de tela passaram (entrada, abertura, ajustes e casca; 1 pulado).
- 5 mil textos fictícios importados no navegador não entraram no HTML: viram um arquivo por idioma, cerca de 27 KB comprimido no teste. Texto real comprime menos: medir no fim da fase 2.
- No worker, `next-intl` quebra com `--conditions=react-server`. `use-intl/core` funciona.
- Custo aceito: a parte pronta antes do servidor passa a ser só a abertura, não o esqueleto de cada tela. Conferir a troca de abas no iPhone na fase 1.

## Global Constraints

- Ler antes: `AGENTS.md`, `docs/regras-ui.md`, `docs/modulos/entrada.md`, `docs/modulos/perfil-ajustes.md`.
- Idiomas: `"pt-BR" | "en" | "es"`. Padrão e reserva: `pt-BR`.
- `IDIOMAS` (ambiente): vazio ou `admin` = só `ADMIN_USER_IDS`; `on` = todos; `off` = ninguém. Só vira `on` no último PR da fase 2.
- Ordem da sugestão: idioma do aparelho, depois país pelo fuso. Nunca GPS. Depois de escolhido, nada troca sozinho.
- Conta que já existe fica em português e não vê a tela nova.
- Moeda sempre `R$`, com `BRL`. Fuso sempre `America/Sao_Paulo`. Hora em 24 h nos três idiomas.
- Nunca traduzir o que a pessoa escreveu, nem `Bubbly` e os nomes dos mascotes. `/admin` fica em português.
- Chave: `modulo.tela.item`, em português sem acento (`login.entrada.criarConta`). Plural e variável em ICU, nunca frase montada com `+`.
- Textos neutros, sem travessão. Inglês dos Estados Unidos, espanhol neutro com "tú".
- Glossário: estabelecimento = business / negocio; cliente = client / cliente; serviço = service / servicio; agendamento = appointment / cita; sinal = deposit / anticipo; vaga = opening / hueco; expediente = working hours / horario; despesa = expense / gasto; Financeiro = Finances / Finanzas; lembrete = reminder / recordatorio; responsável = owner / responsable.
- Migration só entra na main com o ok do Fernando.

## Review Focus

1. Aparelho em inglês, conta antiga em português: depois de entrar, o app fica em português, sem piscar em laço. Teste na tarefa 2.
2. Cookie com valor inválido (`bubbly_lang=xx`): abre em português, sem erro. Teste na tarefa 1.
3. Trocar o idioma no meio do primeiro acesso: o passo e o que foi digitado continuam. Teste na tarefa 3.
4. Duas pessoas no mesmo aparelho: quem entra vê o próprio idioma, não o da anterior. Teste na tarefa 2.
5. Texto longo em espanhol em 320 px: o botão não corta nem cria rolagem lateral. Teste na tarefa 4.
