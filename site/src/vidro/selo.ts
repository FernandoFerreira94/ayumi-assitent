/** Primeiro instante de 01/01/2027 no Brasil (UTC-3). */
const FIM_DO_LANCAMENTO = Date.UTC(2027, 0, 1, 3);

/** Selo do plano Individual e a linha embaixo do preço. `lancamento`: a faixa "Grátis até 31/12" está à vista (launchFree). */
export function textoDoSelo(agora: Date, lancamento: boolean) {
  return lancamento && agora.getTime() < FIM_DO_LANCAMENTO
    ? { texto: "Grátis até 31/12", linha: "Grátis até 31/12. Depois, 7 dias de teste grátis." }
    : { texto: "7 dias grátis", linha: "7 dias de teste grátis. Cancele quando quiser." };
}
