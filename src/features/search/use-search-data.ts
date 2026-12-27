"use client";

import { useRef, useState } from "react";
import { searchDataAction } from "./actions";
import type { FoundData } from "./data-core";

/** Espera a pessoa parar de digitar antes de ir ao servidor. */
const DEBOUNCE_MS = 200;

export const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((done, stop) => {
    const t = setTimeout(done, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(t);
      stop(new DOMException("aborted", "AbortError"));
    });
  });

/** Uma ida ao servidor por texto: Clientes e Serviços perguntam ao mesmo tempo e dividem a mesma resposta. */
export function useData() {
  const last = useRef<{ query: string; result: Promise<FoundData> } | null>(null);
  const [failed, setFailed] = useState(false);
  const ask = async (query: string, signal: AbortSignal) => {
    if (query) await wait(DEBOUNCE_MS, signal);
    if (last.current?.query !== query) {
      last.current = {
        query,
        result: searchDataAction(query).then((r) => {
          if (!r.ok) throw new Error(r.code);
          return r.data;
        }),
      };
    }
    try {
      const data = await last.current.result;
      if (!signal.aborted) setFailed(false);
      return data;
    } catch (e) {
      last.current = null;
      if (!signal.aborted) setFailed(true);
      throw e;
    }
  };
  return { ask, failed };
}
