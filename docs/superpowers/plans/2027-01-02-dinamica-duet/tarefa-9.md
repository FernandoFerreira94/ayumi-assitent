# Tarefa 9: resolvedor, falas e cartões

**Files:** criar `src/features/conversa/{falas.ts,resolver.ts,actions.ts}`; testar em `tests/unit/conversa-falas.test.ts`, `tests/db/conversa-resolver.test.ts`.

**Consumes:** `ler`, `lerComHaiku`, `podeLer`, `ritmo`, `registrar`; `listDay`, `loadFreeSlots`, `findClients`, `clientSummary`, `ownerMoneyRows`, `receivedCents`, `loadPendencias`, `listDueReturns`, `loadBirthdays`, `listBookable`, `loadAgendaScope`, `canAs`, `ownAgendaId`, `scopeFor`, `canOpenPath`, `searchCatalog`, `speak`.

**Produces:**
```ts
export type Cartao =
  | { k: "agenda"; dia: string; itens: { id: string; hora: string; cliente: string; servico: string; aviso?: string }[]; mais: number }
  | { k: "livres"; dia: string; itens: string[]; pedido: Campos; clienteId?: string }
  | { k: "valor"; rotulo: string; centavos: number; linhas: { rotulo: string; centavos: number }[]; href?: string }
  | { k: "clientes"; itens: { id: string; nome: string; detalhe: string }[]; ao: "abrir" | "escolher" }
  | { k: "agendar"; clienteId: string; cliente: string; servicos: { id: string; nome: string }[]; dia: string; hora: string; centavos: number | null; minutos: number; profissionalId?: string }
  | { k: "despesa"; centavos: number; descricao: string; dia: string }
  | { k: "novo_cliente"; nome: string; telefone?: string }
  | { k: "horario"; id: string; cliente: string; quando: string; servico: string; acao: "remarcar" | "cancelar" }
  | { k: "pendencias"; itens: { titulo: string; n: number; href: string }[] }
  | { k: "abrir"; titulo: string; href: string }
  | { k: "escolha"; opcoes: string[] };
export type Resposta = { falas: string[]; cartao?: Cartao; cara: { mood: MascotMood; objeto?: Objeto; fala?: string }; sugestoes: string[]; memoria: Memoria };
export async function resolver(a: { me: Tenant; leitura: Leitura; memoria: Memoria; now: Date; vez: number }): Promise<Resposta>;
export async function conversar(texto: string, memoria: unknown, falas: unknown): Promise<ActionResult<Resposta>>;   // "use server"
export async function abertura(): Promise<ActionResult<Resposta>>;
export function fala(chave: ChaveFala, vars: Record<string, string>, vez: number, ultima?: string): string;          // nunca repete `ultima`
```

- [ ] **Teste `falas`:** cada chave tem 3 ou mais versões; nenhuma passa de 140 letras, tem travessão ou variável sem preencher; duas chamadas seguidas com `ultima` diferem; mascote formal recebe versão sem gíria.
- [ ] **Teste de banco do resolvedor** (relógio fixo), um por intenção, mais:
  - duas "Ana" → cartão `clientes` com `ao:"escolher"`, e a memória guarda `falta:"cliente"`;
  - nome que não existe → oferece cadastrar, sem criar;
  - agendar sem serviço pergunta com até 4 serviços mais usados do cliente; sem hora traz `livres` do dia;
  - hora ocupada diz que está ocupada e mostra as 3 mais perto;
  - dia fechado diz que não abre e mostra o próximo dia com vaga;
  - profissional: agenda, clientes e ganhos só dela; `ganhos` da gerente e da recepção explica que só o responsável vê;
  - conta só para consulta: nunca devolve cartão de gravar;
  - cliente de outra conta nunca aparece;
  - nada é gravado em nenhum caso (contagem das tabelas antes e depois).
- [ ] **Iniciativa:** depois de `agenda_dia`, `ganhos` e `proximo`, no máximo um comentário extra, na ordem: quem não confirmou hoje, vão de 60 min ou mais, aniversariante do dia. Vira sugestão tocável.
- [ ] **`conversar`:** zod (texto 1 a 400, memória e falas com formato fechado; `clienteId` conferido no banco e no recorte da pessoa); `requireTenant`; `ritmo`; `ler`; se baixa certeza e `podeLer`, Haiku; se a leitura ainda for nula, `fora` com as 3 sugestões mais próximas de `searchCatalog`. Registra só quando usou a IA. Papo: a fala da IA conferida; sem ela, template.
- [ ] Commit: `feat(conversa): respostas e cartões com dado real`.
