# Entrada "Folha que cresce" · Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Uma sessão (Opus, a pedido do usuário) executa as 5 tarefas em ordem e se autocheca. Passos com checkbox.

**Goal:** login, cadastro, primeiro contato e primeiro acesso parecerem uma página só.

**Architecture:** um `Palco` guarda fundo, mascote e folha e nunca desmonta; cada tela vira uma `Cena` dentro dele. Ao trocar, a cena antiga deixa uma cópia inerte do DOM que desfoca e some. Lógica de login e de passos não muda.

**Tech Stack:** Next 16, React 19, Tailwind 4, CSS + Web Animations. Nenhuma dependência nova.

**Spec:** `docs/superpowers/specs/2026-12-31-transicoes-entrada-design.md`

**Referência de movimento e medidas:** `referencia/palco.tsx.txt` e `referencia/pagina.css.txt` (variação `vA`). É código de prancha: copie valores, não a estrutura.

| Tarefa | Entrega |
|---|---|
| [1](tarefa-1.md) | `Palco`, `Cena` e poses, com testes |
| [2](tarefa-2.md) | Login e cadastro no palco |
| [3](tarefa-3.md) | Primeiro contato e primeiro acesso no palco |
| [4](tarefa-4.md) | Passagem entre as rotas, conferência visual, docs e PR |
| [5](tarefa-5.md) | Abertura do app unida à mesma animação (login ou Painel) |

## Global Constraints
- Ler antes: `docs/regras-ui.md`, `docs/modulos/liquid-glass.md`, `docs/modulos/marca-ui.md`.
- Cores só por variável (`--primary`, `--m-*`): o mascote escolhido muda tudo. Nada de hex fixo, exceto o preto do botão da Apple.
- Campos com fonte de 16 px ou mais; alvos de toque de 44 px ou mais; campo focado sempre acima do teclado.
- Botão da Apple e do Google com o mesmo tamanho (regra da Apple); Apple só aparece com `apple` ligado.
- Só abaixo de `lg` o palco vale. A partir de `lg` ficam as duas colunas de hoje.
- Botão novo precisa de texto em `features/ajuda-acoes` (teste `ajuda-catalogo`).
- Sem migration. Se surgir necessidade, parar e avisar.
- Textos neutros, sem travessão, sem mudar mensagem de erro.
- Conta com e sem a chave do vidro precisa funcionar: o botão principal continua sendo `Botao`/`SubmitButton`.

## Review Focus
1. Tela baixa (375x667) com conteúdo longo (estabelecimento com endereço aberto): a folha rola por dentro e o botão principal continua visível. Teste na tarefa 3.
2. Toque rápido duas vezes em "Continuar" no meio da passagem: avança um passo só e não sobra cópia na tela. Teste na tarefa 1.
3. Teclado aberto no último campo do cadastro: campo e botão alcançáveis. Teste na tarefa 2.
4. Leitor de tela: a cópia que some não é lida nem focável, e o foco vai ao título novo. Teste na tarefa 1.
5. Volta do Google com erro (`?error=`) ou recusado na agenda: a tela abre na cena certa, com o aviso à vista. Testes na tarefa 2 e 3.
