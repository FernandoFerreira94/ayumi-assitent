# Tarefa 3: primeiro contato e primeiro acesso

**Files:** modificar `src/features/onboarding/EntryScreen.tsx`, `EntryFlow.tsx`, `EntryYou.tsx`, `EntrySalon.tsx`, `EntryHours.tsx`, `AssistantScreen.tsx`, `LockScreen.tsx`, `EntryArt.tsx` (apagar o que ficar sem uso). `steps.ts` **não muda**. Testes: `tests/e2e/primeiro-acesso.spec.ts`, `tests/unit/entrada-telas.test.tsx` (novo), `tests/qa/onboard.mjs`.

**Consumes:** `Palco` e `Cena`. **Produces:** `EntryScreen` ganha `pose?: Pose`, `humor?: MascotMood`, `clima?: MascotWeather`, `texto?: string` e perde `icon` e `align`; `LeaveEntry`, `PrimaryButton`, `SecondaryButton`, `LinkButton`, `Note` seguem exportados (a equipe usa `LeaveEntry`).

`EntryFlow` monta **um** `Palco` em volta de todos os passos; `EntryScreen` vira uma `Cena`. `topo` = Voltar, barra "N de M" e Pular, em branco sobre o fundo.

| Passo | Pose | Humor | Título | Texto na tela |
|---|---|---|---|---|
| assistant | espia | happy | Prazer, {nome}! (sem nome: Prazer!) | Quem vai cuidar da agenda com você? |
| you | espia | neutral (erro: worried) | Posso te chamar de {nome}? (vazio: Como você se chama?) | |
| salon | senta | neutral | Onde você atende? | |
| contacts | senta | curioso | (atual) | |
| hours | senta | curioso | Quando você atende? | |
| messages | senta | happy | Já escrevi as mensagens. | |
| push | cena | alert | Aviso quando o cliente responder? | Confirmou, pediu para remarcar ou marcou um horário. |
| calendar | cena | curioso | Juntar com a agenda do celular? | É opcional. O Bubbly já tem agenda própria. |
| calendar (iPhone) | senta | curioso | Calendário do iPhone | |
| location | cena | neutral, clima `rain` | Quer saber se vai chover? | Uso só a sua cidade. |
| lock | cena | happy | (atual) | |
| intro | senta | orgulho | O que eu faço por você. | |
| install | cena (`in-app` e `widget`: senta) | happy | (atual) | |
| done | senta | estrela | Tudo pronto, {nome}! | |

O título de `you` usa o nome **salvo ao abrir** o passo, não o que está sendo digitado (senão o foco e o leitor de tela pulariam a cada letra).

Decisões:
- "Como funciona?" continua em toda tela que tem `how`, como link discreto abaixo do título.
- `assistant`: seis opções na folha (Bolha primeiro, depois a sugerida pelo segmento e as demais até completar, uma de cada grupo) e "Ver todos", que abre o `MascotChooser` atual no mesmo lugar. Regras de prévia, pular e salvar ficam como estão.
- `messages` fechado mostra os nomes das mensagens com o estado e "Ver e editar mensagens"; aberto é a `MessagesCenter` de hoje. Nada de chave nova que salve sozinha.
- `intro` vira uma lista só com as quatro partes (ícone, nome e uma frase), sem carrossel. Botão "Continuar", Pular vira "Pular" comum.
- `calendar`: Google é o botão principal; "Usar só a agenda do Bubbly" é o branco.
- `LocationScreen` hoje devolve `null` enquanto sonda a permissão: manter a cena anterior no palco até responder, sem piscar.

- [ ] **1. Testes unitários (falham)** em `entrada-telas.test.tsx`: trocar de `you` para `salon` mantém o mesmo `[data-mascote]`; `you` com nome vazio mostra "Como você se chama?" e com "Carla" mostra "Posso te chamar de Carla?", e digitar não muda o título; `assistant` mostra 6 opções e "Ver todos" mostra as abas Masculino, Feminino e Animais; `calendar` com `googleFailed` mostra o aviso "Google não conectado".
- [ ] **2. Atualizar `primeiro-acesso.spec.ts`** aos títulos novos, sem afrouxar o que ele confere (dados salvos, mascote salvo, Voltar, "5 de 9", "7 ativas"). O teste do ícone acima do título sai; os quatro cartões viram a lista.
- [ ] **3. Implementar** pela tabela.
- [ ] **4. e2e novo**, em 375x667: no estabelecimento com o endereço aberto, a folha rola por dentro até o último campo, "Salvar e continuar" segue visível e o título não é coberto.
- [ ] **5.** Rodar os unitários e o e2e do módulo; ajustar os seletores de `tests/qa/onboard.mjs`. Commit: `feat(primeiro-acesso): folha que cresce em todos os passos`.
