# Tarefa 11: novidades do salão dentro da conversa

Pedido de 02/01, 07h05: o que acontece no salão aparece na conversa como cartão que abre, com os dados do atendimento, botões de ação e sugestão do que fazer; ao entrar no app, o que é novo vem separado por "Novo", com data e horário.

**O que já existe e é reaproveitado:** as fontes do sino (`NotificationBell.tsx`), o cartão que abre com fatos e ações (`AvisoCard`), o detalhe sob demanda (`loadAvisoDetail`) e as pendências (`listPendencias`). Uma regra só: resolver na conversa resolve no sino, e o contrário.

**Files:** criar `src/features/conversa/{novidades.ts,novidades-server.ts,sugerir.ts,linha.ts,Novidade.tsx}`; extrair `src/features/notifications/load.ts` do sino; modificar `notifications/core.ts` (`at`), `acoes.ts` e `AvisoCard.tsx` (fechar atendimento, `sugestao`), `store.ts`, `Conversa.tsx`, `Barra.tsx` (número na aba), `aparelho.ts` (abrir na conversa), `duet.css`; testar em `tests/unit/conversa-linha.test.ts`, `conversa-sugerir.test.ts`, `conversa-novidade.test.tsx`, `tests/db/conversa-novidades.test.ts`.

**Produces:**
```ts
// notifications
export async function loadAvisos(me: Tenant, now: Date): Promise<Aviso[]>;   // o que o sino mostra, agora com `at`
// Aviso ganha: at?: string (ISO de quando aconteceu) e o id `close-<atendimento>`
// novidades.ts
export type Novidade = { chave: string; aviso: Aviso; em: string };           // chave = a mesma do sino: id|título
export async function carregarNovidades(): Promise<ActionResult<Novidade[]>>;  // "use server": sino + atendimentos para fechar, mais antiga primeiro, até 30
// linha.ts (puro)
export type Guardada = { chave: string; aviso: Aviso; em: string; vistaEm?: string; fim?: string /* "Horário confirmado" */ };
export type Item = { t: "dia"; rotulo: string } | { t: "novo"; n: number } | { t: "msg"; msg: Msg } | { t: "novidade"; n: Guardada; viva: boolean };
export function juntar(a: { guardadas: Guardada[]; vivas: Novidade[]; agora: string }): Guardada[];
export function montarLinha(a: { msgs: Msg[]; novidades: Guardada[]; vivas: ReadonlySet<string>; corte: string; agora: Date }): Item[];
// sugerir.ts (puro)
export function sugestaoDe(aviso: Aviso, detalhe: AvisoDetail | null, now: Date): string;
```
`Msg` (Tarefa 10) ganha `em: string` (ISO).

- [ ] **Teste `linha`:** ordem por horário, conversa e novidade misturadas; um separador por dia ("Hoje", "Ontem", "Quinta, 31 de dez."); "Novo" aparece **uma vez**, antes do primeiro item que chegou depois do `corte`, com a contagem; sem novidade não aparece; novidade que sumiu do servidor sem ser resolvida aqui fica na história como "Já resolvido", sem botões; a mesma chave nunca duplica; título que mudou (mais mensagens) volta como nova; horário do aparelho atrasado não põe novidade acima do dia dela.
- [ ] **Teste `corte`:** o corte é a última vez em que a conversa foi vista; fica parado enquanto o app está aberto, e só anda na próxima entrada (app aberto de novo ou 30 min em segundo plano).
- [ ] **Teste `sugerir`:** cada tipo tem uma sugestão de até 90 letras, sem travessão: não respondeu a mais de 3 h → "Sugiro pedir de novo."; a menos de 3 h → "Falta pouco. Sugiro chamar no WhatsApp."; quer cancelar → "Dá para oferecer outro horário antes de cancelar."; quer remarcar com horário livre → "O horário pedido está livre. Sugiro aceitar."; vaga aberta → "Sugiro oferecer para <nome>, que espera há mais tempo."; para fechar → "Já passou. Foi atendido ou faltou?"; WhatsApp caiu → "Sem ele os lembretes não saem. Sugiro conectar agora.".
- [ ] **Teste de banco:** profissional recebe só as dela; recepção e gerente não recebem dinheiro; `at` de cada fonte vem do banco (mensagem, `no_reply_at`, criação do agendamento, evento de agenda, fim do atendimento); feito no sino some daqui.
- [ ] **Teste `Novidade`:** fechado mostra ícone, título, resumo e "07:05"; aberto mostra fatos, sugestão e botões; concluir pede a forma de pagamento quando há valor a receber, pelo mesmo caminho do cartão do atendimento; resolver vira linha verde com "Desfazer" e continua na história; só um cartão aberto por vez; conta só para consulta vê sem botões.
- [ ] **Entrada no app:** com a chave, no celular, a primeira tela da sessão é a Conversa (o script da primeira pintura troca `/agenda` sem parâmetros por `/conversa`, uma vez por sessão). Link, aviso do celular e atalho continuam indo para onde apontam. A Bubbly abre com "Chegaram 3 novidades desde ontem às 18h40." ou, sem nada novo, com o resumo do dia.
- [ ] **Ao vivo:** na conversa visível, busca de novo ao voltar para o app e a cada 60 s; fora dela, a cada volta ao app. A aba Conversa mostra quantas são novas, e o mascote avisa uma vez ("2 novidades", "Ver").
- [ ] **Muitas de uma vez:** até 6 cartões; o resto em "Ver mais 9". Vários para fechar entram num cartão só, que abre a lista.
- [ ] **No aparelho:** `localStorage` por conta, 7 dias ou 80 itens, apagado ao sair da conta: o mesmo guardado da Tarefa 10.
- [ ] Commit: `feat(conversa): novidades do salão com ações e divisão do que é novo`.
