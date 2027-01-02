# Tarefa 7: leitor em código

**Files:** criar `src/features/conversa/{tipos.ts,tempo.ts,valor.ts,leitor.ts}`; testar em `tests/unit/conversa-tempo.test.ts`, `conversa-valor.test.ts`, `conversa-leitor.test.ts`.

**Produces:**
```ts
// tipos.ts
export const INTENCOES = ["agenda_dia","proximo","horarios_livres","agendar","remarcar","cancelar","ganhos","despesa","cliente","novo_cliente","pendencias","sumidos","aniversariantes","abrir_tela","desfazer","ajuda","saudacao","agradecimento","nao","papo","fora"] as const;
export type Intencao = (typeof INTENCOES)[number];
export type Periodo = "dia" | "semana" | "mes";
export type Campos = { cliente?: string; servicos?: string[]; dia?: string /* YYYY-MM-DD */; hora?: string /* HH:MM */; turno?: "manha" | "tarde" | "noite"; valor?: number /* centavos */; descricao?: string; periodo?: Periodo; tela?: string; telefone?: string };
export type Leitura = { intencao: Intencao; campos: Campos; certeza: "alta" | "baixa"; fonte: "codigo" | "ia"; reacao?: string };
export type Memoria = { intencao?: Intencao; campos: Campos; clienteId?: string; falta?: "cliente" | "servico" | "dia" | "hora" | "valor" | "descricao"; ultimaFala?: string };
// tempo.ts
export function acharDia(t: string, hoje: string): string | undefined;
export function acharHora(t: string): string | undefined;
export function acharTurno(t: string): Campos["turno"];
export function acharPeriodo(t: string): Periodo | undefined;
// valor.ts
export function acharValor(t: string): number | undefined;
// leitor.ts
export function ler(texto: string, ctx: { hoje: string; memoria: Memoria; servicos: { id: string; name: string }[] }): Leitura;
```

- [ ] **Teste `tempo`** (hoje = sábado 2027-01-02): "amanhã" 01-03; "depois de amanhã" 01-04; "sexta" 01-08; "sábado" 01-02; "sábado que vem" 01-09; "dia 15" 01-15; "dia 1" 02-01; "15/01" e "15 de janeiro" 01-15; "31/02" nada; "às 15h", "15:00", "3 da tarde", "três e meia da tarde" → 15:00/15:00/15:00/15:30; "meio dia" 12:00; "das 9" 09:00; "25h" nada; "R$ 15" não vira hora.
- [ ] **Teste `valor`:** "80", "R$ 80", "80 reais" 8000; "R$ 1.250,90" 125090; "1,5 mil" 150000; "12 99999 8888" nada; "às 15h" nada; "0" nada.
- [ ] **Teste `leitor`**, alta certeza, com erros comuns de digitação: "como ta meu dia" agenda_dia/hoje; "quem é o próximo" proximo; "tem horario livre sabado" horarios_livres; "marca a ana amanha as 14 corte" agendar com cliente "ana", dia, hora e serviço; "quanto entrou essa semana" ganhos/semana; "gastei 80 com shampoo" despesa/8000/"shampoo"; "cadastra a Júlia 12 98888-7777" novo_cliente com telefone; "abre os serviços" abrir_tela/`/servicos`; "oi" saudacao; "valeu" agradecimento; "desfaz" desfazer; "cancela a ana amanhã" cancelar.
- [ ] **Teste de memória:** com `{intencao:"horarios_livres",campos:{dia:"2027-01-03"}}`, "e na sexta?" mantém a intenção e troca o dia; com `{intencao:"agendar",falta:"hora"}`, "14" vira 14:00 e "às 3" vira 15:00; "às 14 com escova" completa hora e serviço; "deixa pra lá" = nao; intenção nova no meio ("quanto entrou hoje?") troca de assunto.
- [ ] **Baixa certeza** (vai para a IA): "acho que a moça de ontem não gostou", "tem como encaixar alguém?", frase com dois verbos de intenções diferentes.
- [ ] **Regra:** normaliza com `normalize` de `search/match.ts`; cada intenção tem verbos e palavras; pontua; certeza alta quando a melhor tem verbo **ou** palavra forte e vence a segunda por 2. Nome do cliente = o que sobra depois de tirar verbo, dia, hora, serviço, valor e artigos; nunca inventa.
- [ ] Commit: `feat(conversa): leitor de pedidos em código`.
