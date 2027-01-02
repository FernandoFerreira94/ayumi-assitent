# Tarefa 10: tela da conversa

**Files:** criar `src/app/(app)/conversa/{page.tsx,loading.tsx}`, `src/features/conversa/{store.ts,Conversa.tsx,cartoes/index.tsx}`; modificar `nav-items.ts` (item para tablet/desktop), `search/catalog.ts`, `ajuda-acoes`, `duet.css`, `signOutAndReload` (limpa a conversa); testar em `tests/unit/conversa-store.test.ts`, `conversa-tela.test.tsx`.

**Produces:**
```ts
export type Msg = { id: number; em: string; eu: boolean; texto: string; cartao?: Cartao; feito?: "ok" | "nao" };
export function enviar(texto: string): Promise<void>;  export function limparConversa(): void;
export const useConversa: () => { msgs: Msg[]; pensando: boolean; sugestoes: string[] };
```

- [ ] **Teste `store`:** enviar mostra a minha fala na hora e liga `pensando`; a resposta chega em falas separadas por 420 ms; dois envios seguidos entram em fila, na ordem; erro de rede mostra fala com "Tentar de novo" que reenvia o mesmo texto; `limparConversa` no meio do caminho descarta a resposta que chegar; `localStorage` guarda as últimas 80 de até 7 dias por conta (`bubbly-conversa:<tenant>:<user>`), e outra conta começa vazia; armazenamento bloqueado não quebra.
- [ ] **Teste `tela`:** cartão `agendar` tem "Confirmar" e "Agora não"; tocar duas vezes grava uma vez; sucesso troca o botão por "Agendado" e oferece "Desfazer" e "Ver"; erro da action mostra o texto do catálogo de erros e mantém o botão; `livres` monta o pedido com o horário tocado; lista de mensagens é `role="log"`.
- [ ] **Botões de gravar:** `agendar` → `createAppointment`; `despesa` → `createExpense`; `novo_cliente` → `createClient`; `horario` abre o atendimento (`/calendario?d=…&a=<id>`, o endereço que o sino já usa); `escolha`, `clientes` e `livres` viram a próxima mensagem. Desfazer: `loadRecent` + `undoRecent`, como na pílula.
- [ ] **Página:** chave desligada → `redirect("/agenda")`. Abre com `abertura()` e 3 a 4 sugestões; conversa guardada volta no fim da rolagem. Em 48rem ou mais: coluna de 720 px com `<Campo dentro />` preso embaixo, mascote no alto da coluna.
- [ ] **Visual** de `referencia/fone.css.txt`, seção "mensagens": minha fala voa do campo, a dela chega com mola, três pontinhos; fonte 16 px; cartão branco de raio 24.
- [ ] Mascote: `pensar(true)` ao enviar, `falar(resposta.cara)` ao chegar.
- [ ] Commit: `feat(conversa): tela da conversa com a Bubbly`.
