import { fail, type ActionResult } from "./errors";

/** Redirecionamento do Next vem como erro na chamada da ação: precisa seguir até ele. */
const isNextSignal = (e: unknown) =>
  typeof e === "object" && e !== null && "digest" in e && String(e.digest).startsWith("NEXT_");

/**
 * Ação chamada pela tela. Sem internet (ou com o servidor fora) a chamada quebra em vez de devolver erro, e a tela
 * inteira virava "Algo deu errado", ou o botão ficava girando: aqui vira o aviso de sempre, com o que foi digitado no lugar.
 */
export function orOffline<T extends ActionResult<unknown>>(call: Promise<T>): Promise<T | ActionResult<never>> {
  return call.catch((e: unknown) => {
    if (isNextSignal(e)) throw e;
    return fail("NETWORK");
  });
}
