"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { lazy, Suspense, useEffect, useState } from "react";
import { OPEN_SELL, openSell, type SellPreset } from "./open";

const SellSheet = lazy(() => import("./SellSheet").then((m) => ({ default: m.SellSheet })));

/** Folha de venda de qualquer tela. O código só baixa na primeira vez que alguém abre. */
export function SellHost() {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const [state, setState] = useState<{ key: number; open: boolean; preset: SellPreset } | null>(null);

  useEffect(() => {
    function onOpen(e: Event) {
      const preset = (e as CustomEvent<SellPreset>).detail ?? {};
      // key: cada abertura começa do zero, com outra chave de pedido
      setState((s) => ({ key: (s?.key ?? 0) + 1, open: true, preset }));
    }
    window.addEventListener(OPEN_SELL, onOpen);
    return () => window.removeEventListener(OPEN_SELL, onOpen);
  }, []);

  // /produtos?vender=1 (busca e guia): abre e sai do endereço
  useEffect(() => {
    if (pathname !== "/produtos" || params.get("vender") !== "1") return;
    openSell({ pickNow: true });
    const rest = new URLSearchParams(params);
    rest.delete("vender");
    router.replace(rest.size ? `${pathname}?${rest}` : pathname);
  }, [params, pathname, router]);

  if (!state) return null;
  return (
    <Suspense fallback={null}>
      <SellSheet
        key={state.key}
        open={state.open}
        initial={state.preset}
        onClose={() => setState((s) => (s ? { ...s, open: false } : s))}
      />
    </Suspense>
  );
}
